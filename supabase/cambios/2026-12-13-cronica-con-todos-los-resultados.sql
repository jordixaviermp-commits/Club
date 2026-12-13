-- Una crónica no se redacta ni se aprueba hasta que todos los inscritos de la carrera han puesto su resultado
-- (puesto o «no terminó»); si no, el post sale incompleto y desfasado. El corredor SÍ puede enviar su texto en cualquier momento:
-- se guarda y se queda esperando. Cuenta como resultado el puesto o el abandono. Una carrera que ya pasó a «Carreras hechas»
-- (o sin inscripción) no bloquea. Quien se da de baja desaparece de la inscripción, así que tampoco bloquea.

-- 1) Nombres de los inscritos que aún no tienen resultado (vacío = completa). Una sola regla para todo lo de abajo.
create or replace function public.chronicle_missing(p_key text)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(u.name order by u.name), '{}')
    from registrations g
    join registration_entries e on e.registration_id = g.id
    join runners u on u.id = e.runner_id
   where not g.suspended
     and to_char(g.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(g.name) = p_key
     and e.self_position is null and not coalesce(e.self_dnf, false)
$$;
revoke all on function public.chronicle_missing(text) from public, anon, authenticated;

-- 2) Claude no redacta mientras falte algún resultado (no cuenta intento ni cambia el estado: la deja marcada «espera_resultados» y espera).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.chronicle_ai_queue(uuid)'::regprocedure);
  if d not like '%chronicle_missing%' then
    d := replace(d, 'if p.id is null or p.status not in (''enviada'', ''lista'') or p.ai_tries >= 3 then return; end if;',
                    'if p.id is null or p.status not in (''enviada'', ''lista'') or p.ai_tries >= 3 then return; end if;
  if cardinality(public.chronicle_missing(p.race_key)) > 0 then update chronicle_posts set ai_error = ''espera_resultados'' where id = p_id; return; end if;   -- faltan resultados de algún inscrito: espera (queda marcada para reactivarla después)');
    execute d;
  end if;
end $$;

-- 3) La recogida (que ya corre cada pocos minutos) pone en marcha SOLO las crónicas que esperaban (marcadas) cuando ya están todos los resultados.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.chronicle_ai_collect_all()'::regprocedure);
  if d not like '%chronicle_missing%' then
    d := replace(d, 'begin
  for r in select id, ai_req, ai_at from chronicle_posts where ai_state = ''pendiente''',
                    'begin
  for r in select id, race_key from chronicle_posts where status = ''enviada'' and ai_state is null and ai_error = ''espera_resultados'' loop
    if cardinality(public.chronicle_missing(r.race_key)) = 0 then perform public.chronicle_ai_queue(r.id); end if;   -- ya están todos los resultados
  end loop;
  for r in select id, ai_req, ai_at from chronicle_posts where ai_state = ''pendiente''');
    execute d;
  end if;
end $$;

-- 4) La dirección no puede aprobarla («lista») mientras falte algún resultado. Solo se vigila ese paso: lista → publicando → publicada sigue igual.
create or replace function public.trg_chronicle_ready() returns trigger language plpgsql security definer set search_path = public as $$
declare m text[];
begin
  if new.status = 'lista' and old.status is distinct from 'lista' then
    m := public.chronicle_missing(new.race_key);
    if cardinality(m) > 0 then raise exception 'faltan_resultados: %', array_to_string(m, ', ') using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
revoke all on function public.trg_chronicle_ready() from public, anon, authenticated;
drop trigger if exists chronicle_ready on public.chronicle_posts;
create trigger chronicle_ready before update of status on public.chronicle_posts for each row execute function public.trg_chronicle_ready();
