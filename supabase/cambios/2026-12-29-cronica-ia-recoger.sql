-- Crónicas con IA: la respuesta de Claude se recoge sola cada 5 minutos y, si falla, queda anotado el motivo.
-- Por qué: la base solo guarda las respuestas web 6 horas (pg_net). Antes solo se recogían al abrir dirección la pantalla
-- de Crónicas; una crónica mandada por la noche se perdía (Claude contestaba y se cobraba, pero salía «No se pudo corregir sola»).
-- DOS trozos cortos (pégalos uno a uno; se pueden repetir).

-- ===== TROZO 1: motivo del error y recogida =====
alter table public.chronicle_posts add column if not exists ai_error text;   -- por qué falló la corrección con Claude (HTTP y mensaje de la API)

-- Recoge las respuestas de Claude ya llegadas. Interna: la llaman la tarea de pg_cron y admin_chronicle_ai_collect.
create or replace function public.chronicle_ai_collect_all()
returns int language plpgsql security definer set search_path = public as $$
declare r record; resp record; txt text; err text; n int := 0;
begin
  for r in select id, ai_req, ai_at from chronicle_posts where ai_state = 'pendiente' and ai_req is not null loop
    select * into resp from net._http_response where id = r.ai_req;
    if resp.id is null then
      if r.ai_at < now() - interval '30 minutes' then
        update chronicle_posts set ai_state = 'error', ai_error = 'sin respuesta: no llegó o caducó en el servidor' where id = r.id; n := n + 1;
      end if;
    else
      txt := null; err := null;
      begin
        if resp.status_code = 200 then
          select string_agg(b->>'text', E'\n') into txt from jsonb_array_elements(resp.content::jsonb->'content') b where b->>'type' = 'text';   -- puede venir un bloque de razonamiento antes del texto
          txt := nullif(trim(txt), '');
          if txt is null then err := 'HTTP 200: respuesta sin texto'; end if;
        elsif resp.status_code is null then
          err := 'sin conexión: ' || coalesce(nullif(resp.error_msg, ''), 'error de red');
        else
          err := 'HTTP ' || resp.status_code || coalesce(': ' || nullif(resp.content::jsonb->'error'->>'message', ''), '');
        end if;
      exception when others then
        err := coalesce(err, 'HTTP ' || coalesce(resp.status_code::text, '?') || ': respuesta ilegible');
      end;
      update chronicle_posts set ai_state = case when txt is null then 'error' else 'hecho' end,
        ai_error = case when txt is null then left(coalesce(err, 'error desconocido'), 300) end,
        final_text = case when txt is not null and coalesce(final_text, '') = '' then left(txt, 4000) else final_text end where id = r.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.chronicle_ai_collect_all() from public, anon, authenticated;

create or replace function public.admin_chronicle_ai_collect()
returns int language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  return public.chronicle_ai_collect_all();
end $$;
grant execute on function public.admin_chronicle_ai_collect() to authenticated;
revoke execute on function public.admin_chronicle_ai_collect() from anon, public;

create or replace function public.admin_chronicle_ai_retry(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update chronicle_posts set ai_tries = 0, ai_state = null, ai_error = null where id = p_id and status in ('enviada', 'lista');
  perform public.chronicle_ai_queue(p_id);
end $$;
grant execute on function public.admin_chronicle_ai_retry(uuid) to authenticated;
revoke execute on function public.admin_chronicle_ai_retry(uuid) from anon, public;

-- ===== TROZO 2: recogida automática cada 5 minutos (pg_cron) =====
create extension if not exists pg_cron;
select cron.schedule('cronicas-ia-recoger', '*/5 * * * *', 'select public.chronicle_ai_collect_all()');

select 'recogida automática de crónicas activada' as resultado;
