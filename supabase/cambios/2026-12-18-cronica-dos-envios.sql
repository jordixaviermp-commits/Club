-- La crónica se manda una vez y el corredor puede editarla UNA sola vez mientras está «en revisión» (máximo 2 versiones en total);
-- al editarla queda un aviso para la dirección en Movimientos. UN solo trozo; se puede repetir.
alter table public.chronicle_posts add column if not exists edits int not null default 0 check (edits between 0 and 1);
alter table public.chronicle_posts add column if not exists edited_at timestamptz;

create or replace function public.runner_chronicle_send(p_code text, p_key text, p_name text, p_date date, p_body text, p_p1 text, p_p2 text,
                                                         p_kind text default null, p_id uuid default null, p_results jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_who text; v_post uuid; v_st text; v_ed int; v_n int; it jsonb; v_rid uuid; v_pos int; v_gen int; v_time int; v_last date; v_dnf boolean;
begin
  select id, name into v_runner, v_who from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if p_key is null or length(p_key) not between 3 and 200 or length(trim(coalesce(p_body, ''))) not between 1 and 4000 or length(coalesce(p_name, '')) > 200 then raise exception 'datos_no_validos'; end if;
  select id, status, edits into v_post, v_st, v_ed from chronicle_posts where runner_id = v_runner and race_key = p_key;
  if v_st is not null and v_st <> 'enviada' then raise exception 'ya_en_proceso'; end if;
  if v_post is not null and v_ed >= 1 then raise exception 'limite_ediciones'; end if;   -- la crónica se manda una vez y se edita una sola vez: en total 2
  -- resultados de los compañeros: solo se rellenan los que aún no tienen el suyo (nunca se pisa uno puesto)
  if jsonb_typeof(p_results) = 'array' and p_kind in ('reg', 'race') and p_id is not null then
    if not (case when p_kind = 'reg' then exists (select 1 from registration_entries where registration_id = p_id and runner_id = v_runner)
                 else exists (select 1 from results where race_id = p_id and runner_id = v_runner) end) then raise exception 'no_es_tuya' using errcode = '42501'; end if;
    -- los 2 primeros días tras la carrera cada uno pone el suyo; desde el tercero, cualquiera puede poner los que falten
    select case when p_kind = 'reg' then (select coalesce(end_date, date) from registrations where id = p_id) else (select coalesce(end_date, date) from races where id = p_id) end into v_last;
    for it in select * from jsonb_array_elements(p_results) loop
      v_rid := (it->>'runner_id')::uuid; v_pos := (it->>'position')::int; v_gen := (it->>'general')::int; v_time := (it->>'time')::int; v_dnf := coalesce((it->>'dnf')::boolean, false);
      if v_rid = v_runner then continue; end if;
      if not v_dnf and (v_pos is null or v_pos < 1 or v_pos > 999 or v_gen is null or v_gen < v_pos or v_gen > 9999 or v_time is null or v_time < 1 or v_time > 3600000) then raise exception 'datos_no_validos'; end if;
      if p_kind = 'reg' then
        update registration_entries set self_position = case when v_dnf then null else v_pos end, self_general_position = case when v_dnf then null else v_gen end,
               self_time_seconds = case when v_dnf then null else v_time end, self_dnf = v_dnf, self_reported_at = now(),
               self_podium_type = case when not v_dnf and v_pos between 1 and 3 then coalesce(self_podium_type, 'suelta') else null end
         where registration_id = p_id and runner_id = v_rid and self_position is null and not self_dnf;
      else
        update results set position = case when v_dnf then null else v_pos end, general_position = case when v_dnf then null else v_gen end,
               time_seconds = case when v_dnf then null else v_time end, dnf = v_dnf, self_reported = true
         where race_id = p_id and runner_id = v_rid and position is null and not dnf;
      end if;
      get diagnostics v_n = row_count;
      if v_n > 0 and current_date < v_last + 3 then raise exception 'plazo_resultados'; end if;
      if v_n > 0 then
        perform public.log_change(v_who, 'result', p_id, 'resultado', case when v_dnf then format('marcó que %s abandonó en %s', (select name from runners where id = v_rid), p_name) else format('puso el resultado de %s: %sº en %s', (select name from runners where id = v_rid), v_pos, p_name) end);
      end if;
    end loop;
  end if;
  if v_post is null then
    insert into chronicle_posts (runner_id, race_key, race_name, race_date, body) values (v_runner, p_key, coalesce(nullif(trim(p_name), ''), 'Carrera'), p_date, trim(p_body)) returning id into v_post;
  else
    update chronicle_posts set body = trim(p_body), updated_at = now(), edits = edits + 1, edited_at = now() where id = v_post;
    perform public.log_change(v_who, 'chronicle', v_post, 'editó', format('editó su crónica de %s (2.ª y última versión): revísala', coalesce(nullif(trim(p_name), ''), 'la carrera')));   -- aviso para la dirección (sale en Movimientos)
  end if;
  if p_p1 is not null or p_p2 is not null then
    delete from chronicle_photos where post_id = v_post;
    if p_p1 is not null then insert into chronicle_photos (post_id, ord, data) values (v_post, 1, p_p1); end if;
    if p_p2 is not null then insert into chronicle_photos (post_id, ord, data) values (v_post, case when p_p1 is null then 1 else 2 end, p_p2); end if;
  end if;
  select count(*) into v_n from chronicle_photos where post_id = v_post;
  update chronicle_posts set photos = v_n where id = v_post;
  insert into chronicles (runner_id, race_key) values (v_runner, p_key) on conflict do nothing;
end $$;
grant execute on function public.runner_chronicle_send(text, text, text, date, text, text, text, text, uuid, jsonb) to anon, authenticated;

create or replace function public.runner_chronicle_posts(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', race_key, 'name', race_name, 'body', body, 'status', status, 'photos', photos,
                                                       'final', case when status in ('lista', 'publicada') then final_text end, 'pub_at', published_at, 'edits', edits) order by created_at desc)
                     from chronicle_posts where runner_id = v_runner), '[]'::jsonb);
end $$;
grant execute on function public.runner_chronicle_posts(text) to anon, authenticated;

create or replace function public.admin_movements(p_limit int default 300)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'solo_direccion' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(m.x order by m.at desc) from (
      select e.created_at as at, jsonb_build_object('at', e.created_at, 'who', r.name, 'kind', 'inscripcion', 'text', format('se inscribió en %s (%s)', g.name, to_char(g.date, 'DD/MM/YYYY'))) as x
        from registration_entries e join runners r on r.id = e.runner_id join registrations g on g.id = e.registration_id where e.created_at is not null
      union all
      select e.paid_at, jsonb_build_object('at', e.paid_at, 'who', r.name, 'kind', 'pago', 'text', format('marcó como pagada su inscripción en %s', g.name))
        from registration_entries e join runners r on r.id = e.runner_id join registrations g on g.id = e.registration_id where e.paid_at is not null
      union all
      select c.done_at, jsonb_build_object('at', c.done_at, 'who', r.name, 'kind', 'cronica', 'text', format('pasó la crónica de %s (%s)', initcap(split_part(c.race_key, '|', 2)), split_part(c.race_key, '|', 1)))
        from chronicles c join runners r on r.id = c.runner_id
      union all
      select l.at, jsonb_build_object('at', l.at, 'who', l.actor, 'kind',
               case when l.action = 'baja' then 'baja' when l.entity = 'result' then 'resultado' when l.entity = 'chronicle' then 'cronica' when l.entity in ('race', 'registration') then 'carrera' else 'otro' end, 'text', l.summary)
        from change_log l
      order by at desc limit greatest(1, least(coalesce(p_limit, 300), 1000))
    ) m), '[]'::jsonb);
end $$;

grant execute on function public.admin_movements(int) to authenticated;
revoke execute on function public.admin_movements(int) from anon, public;
