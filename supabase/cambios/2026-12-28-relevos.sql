-- Relevos: el corredor etiqueta a los compañeros de su equipo en una carrera (sin límite). Aparte de «race_pairs» (parejas), que no se toca.
-- Los compañeros etiquetados que son del club ven el equipo en su propia carrera.
create table if not exists public.race_relays (
  race_key  text not null check (length(race_key) between 3 and 200),
  runner_id uuid not null references public.runners(id) on delete cascade,
  member    text not null check (length(btrim(member)) between 1 and 60),
  member_id uuid references public.runners(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (race_key, runner_id, member)
);
alter table public.race_relays enable row level security;
drop policy if exists admin_all on public.race_relays;
create policy admin_all on public.race_relays for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- p_members: [{"id": "<corredor del club>"} | {"name": "Nombre libre"}, …]. Sustituye el equipo anterior; [] lo quita.
create or replace function public.runner_set_relay(p_code text, p_kind text, p_id uuid, p_members jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_date date; v_name text; v_key text; m jsonb; v_n text; v_mid uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if p_kind = 'reg' then
    select date, name into v_date, v_name from registrations where id = p_id;
    if not exists (select 1 from registration_entries where registration_id = p_id and runner_id = v_runner) then raise exception 'no_es_tuya' using errcode = '42501'; end if;
  elsif p_kind = 'race' then
    select date, name into v_date, v_name from races where id = p_id;
    if not exists (select 1 from results where race_id = p_id and runner_id = v_runner) then raise exception 'no_es_tuya' using errcode = '42501'; end if;
  else raise exception 'tipo_no_valido'; end if;
  if v_date is null then raise exception 'no_existe'; end if;
  if p_members is null or jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) > 40 then raise exception 'datos_no_validos'; end if;
  perform public.assert_result_open(p_kind, p_id, v_runner);
  v_key := to_char(v_date, 'YYYY-MM-DD') || '|' || public.cron_name_key(v_name);
  delete from race_relays where race_key = v_key and runner_id = v_runner;
  for m in select value from jsonb_array_elements(p_members) loop
    v_mid := nullif(m->>'id', '')::uuid;
    v_n := left(btrim(coalesce(m->>'name', '')), 60);
    if v_mid is not null then
      if v_mid = v_runner then continue; end if;
      select left(name, 60) into v_n from runners where id = v_mid;
      if v_n is null then continue; end if;
    end if;
    if v_n = '' then continue; end if;
    insert into race_relays (race_key, runner_id, member, member_id) values (v_key, v_runner, v_n, v_mid) on conflict do nothing;
  end loop;
end $$;
grant execute on function public.runner_set_relay(text, text, uuid, jsonb) to anon, authenticated;

-- Mis equipos de relevos y los equipos en los que me han etiquetado: [{key, owner_id, owner, mine, members: [{name, id}]}]
create or replace function public.runner_relays(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', t.race_key, 'owner_id', t.runner_id, 'owner', o.name, 'mine', t.runner_id = v_runner,
                     'members', (select jsonb_agg(jsonb_build_object('name', m.member, 'id', m.member_id) order by m.member) from race_relays m where m.race_key = t.race_key and m.runner_id = t.runner_id)))
                   from (select distinct race_key, runner_id from race_relays where runner_id = v_runner or member_id = v_runner) t
                   join runners o on o.id = t.runner_id), '[]'::jsonb);
end $$;
grant execute on function public.runner_relays(text) to anon, authenticated;
