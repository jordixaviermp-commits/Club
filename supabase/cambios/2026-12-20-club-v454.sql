-- Club v454. Actualización incremental desde v453 para bases de datos existentes.
-- Ejecutar el archivo entero en el editor SQL del proyecto antes de publicar v454.
-- No sustituye a schema.sql para una instalación nueva.
begin;
set local lock_timeout = '4s';
alter table public.runner_watch add column if not exists circuit text;
create or replace function public.admin_save_closing(p_year integer, p_entries jsonb, p_expected jsonb)
returns void language plpgsql security invoker set search_path = public as $$
declare
  y text := p_year::text;
  balances jsonb;
  meta jsonb;
begin
  perform public.require_admin();
  if p_year is null or p_year not between 2027 and 9999 then raise exception 'cierre_incompleto'; end if;
  insert into public.settings (key, value) values ('bonus_cierre', '{}'::jsonb), ('bonus_cierre_meta', '{}'::jsonb)
    on conflict (key) do nothing;
  select value into strict balances from public.settings where key = 'bonus_cierre' for update;
  select value into strict meta from public.settings where key = 'bonus_cierre_meta' for update;
  if jsonb_typeof(balances) <> 'object' or jsonb_typeof(meta) <> 'object' then raise exception 'cierre_incompleto'; end if;
  if (balances->y) is distinct from p_expected then raise exception 'cierre_modificado'; end if;
  if p_entries is null then
    if p_expected is null or not (meta ? y) then raise exception 'cierre_modificado'; end if;
    balances := balances - y;
    meta := meta - y;
  else
    if p_expected is not null then raise exception 'cierre_modificado'; end if;
    if jsonb_typeof(p_entries) <> 'object' or p_entries = '{}'::jsonb then raise exception 'cierre_incompleto'; end if;
    if exists (select 1 from jsonb_each(p_entries) e
        where jsonb_typeof(e.value->'total') is distinct from 'number'
           or jsonb_typeof(e.value->'pagado') is distinct from 'number') then raise exception 'cierre_incompleto'; end if;
    balances := jsonb_set(balances, array[y], p_entries);
    meta := jsonb_set(meta, array[y], jsonb_build_object('at', (now() at time zone 'Europe/Madrid')::date));
  end if;
  update public.settings set value = balances where key = 'bonus_cierre';
  if not found then raise exception 'cierre_incompleto'; end if;
  update public.settings set value = meta where key = 'bonus_cierre_meta';
  if not found then raise exception 'cierre_incompleto'; end if;
end $$;
revoke all on function public.admin_save_closing(integer, jsonb, jsonb) from public, anon;
grant execute on function public.admin_save_closing(integer, jsonb, jsonb) to authenticated;

-- LOGISTICA V454
-- Historial privado de pagos de inscripciones retiradas o ya pasadas a resultados.
-- La clave de inscripción sobrevive a su borrado. El titular sigue siendo obligatorio.
create table if not exists public.runner_payment_archive (
  runner_id uuid not null references public.runners(id) on delete cascade,
  registration_id uuid not null,
  race_name text not null,
  race_date date not null,
  paid_at timestamptz not null,
  paid_amount numeric(8,2),
  primary key (runner_id, registration_id)
);
alter table public.runner_payment_archive enable row level security;
revoke all on public.runner_payment_archive from public, anon, authenticated;

-- Antes de un borrado en cascada aún disponemos del nombre y de la fecha de la prueba.
create or replace function public.keep_registration_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare reg uuid; rid uuid;
begin
  if tg_op = 'INSERT' then
    if new.paid_at is null then
      delete from public.runner_payment_archive a
       where a.runner_id = new.runner_id and a.registration_id = new.registration_id
       returning a.paid_at, a.paid_amount into new.paid_at, new.paid_amount;
    else
      delete from public.runner_payment_archive a
       where a.runner_id = new.runner_id and a.registration_id = new.registration_id;
    end if;
    return new;
  end if;
  if tg_table_name = 'registrations' then
    reg := old.id;
  else
    if old.paid_at is null then return old; end if;
    reg := old.registration_id;
    rid := old.runner_id;
  end if;
  insert into public.runner_payment_archive (runner_id, registration_id, race_name, race_date, paid_at, paid_amount)
    select e.runner_id, g.id, g.name, g.date, e.paid_at, e.paid_amount
      from public.registrations g join public.registration_entries e on e.registration_id = g.id
      join public.runners r on r.id = e.runner_id
      where g.id = reg and (rid is null or e.runner_id = rid) and e.paid_at is not null
    on conflict (runner_id, registration_id) do update
      set race_name = excluded.race_name, race_date = excluded.race_date,
          paid_at = excluded.paid_at, paid_amount = excluded.paid_amount;
  return old;
end $$;
revoke all on function public.keep_registration_payment() from public, anon, authenticated;
drop trigger if exists keep_entry_payment on public.registration_entries;
create trigger keep_entry_payment before insert or delete on public.registration_entries
  for each row execute function public.keep_registration_payment();
drop trigger if exists keep_race_payments on public.registrations;
create trigger keep_race_payments before delete on public.registrations
  for each row execute function public.keep_registration_payment();

-- Aviso individual a pasajeros cuando se retire la oferta, también por baja del conductor.
alter table public.registration_entries add column if not exists car_cancelled boolean;
create or replace function public.notify_car_cancellation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.registration_entries e set car_cancelled = true
   where e.registration_id = old.registration_id and exists (
     select 1 from public.car_riders p where p.offer_id = old.id and p.runner_id = e.runner_id
   );
  return old;
end $$;
revoke all on function public.notify_car_cancellation() from public, anon, authenticated;
drop trigger if exists lost_car on public.car_offers;
create trigger lost_car before delete on public.car_offers
  for each row execute function public.notify_car_cancellation();

-- Las reservas y los acompañantes siguen la carrera. Las fechas del hotel nunca se cambian automáticamente.
alter table public.runner_race_plan add column if not exists rescheduled_from date;
do $$
declare fk text;
begin
  select conname into fk from pg_constraint where conrelid = 'public.runner_plan_share'::regclass
    and confrelid = 'public.runner_race_plan'::regclass and contype = 'f' and confupdtype <> 'c';
  if fk is not null then
    execute format('alter table public.runner_plan_share drop constraint %I, add constraint %I foreign key (owner_id, race_key) references public.runner_race_plan(runner_id, race_key) on update cascade on delete cascade', fk, fk);
  end if;
end $$;
create or replace function public.follow_registration_schedule()
returns trigger language plpgsql security definer set search_path = '' as $$
declare old_key text := to_char(old.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(old.name);
        new_key text := to_char(new.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(new.name);
begin
  if old_key is distinct from new_key then
    if exists (select 1 from public.runner_race_plan a join public.runner_race_plan b
            on a.runner_id = b.runner_id where a.race_key = old_key and b.race_key = new_key) then
      raise exception 'conflicto_reserva';
    end if;
    update public.runner_race_plan
      set race_key = new_key, race_date = new.date, race_name = new.name,
          rescheduled_from = case when hotel and old.date <> new.date then coalesce(rescheduled_from, old.date) else rescheduled_from end
      where race_key = old_key;
  end if;
  return new;
end $$;
revoke all on function public.follow_registration_schedule() from public, anon, authenticated;
drop trigger if exists follow_schedule on public.registrations;
create trigger follow_schedule after update of date, name on public.registrations
  for each row execute function public.follow_registration_schedule();
-- Los clientes antiguos también deben pasar por Dirección.
revoke execute on function public.runner_set_suspended(text, uuid, boolean) from public, anon;

-- El plus se concede una vez por persona, temporada y liga. Las solicitudes
-- pendientes también reservan la liga. Los registros históricos se conservan.
grant execute on function public.norm_name(text) to authenticated;
create or replace function public.check_circuit_podium()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_key text := public.norm_name(new.circuit);
begin
  if v_key = '' then raise exception 'nombre_no_valido'; end if;
  perform pg_advisory_xact_lock(hashtext(new.runner_id::text), hashtext(new.year::text || '|' || v_key));
  if exists (select 1 from public.circuit_podiums c
              where c.runner_id = new.runner_id and c.year = new.year
                and public.norm_name(c.circuit) = v_key and c.id <> new.id) then
    raise exception 'circuito_repetido';
  end if;
  return new;
end $$;
revoke all on function public.check_circuit_podium() from public, anon, authenticated;
drop trigger if exists check_circuit_podium on public.circuit_podiums;
create trigger check_circuit_podium before insert or update of runner_id, year, circuit, status
  on public.circuit_podiums for each row execute function public.check_circuit_podium();

-- Vuelta por etapas. Conserva el contrato de lectura (clave y ordinal) para los
-- móviles antiguos. El id de la etapa permite mover cada resultado en la misma
-- transacción que cambia la ficha. Ante cualquier ambigüedad se cancela la edición.
create or replace function public.follow_stage_results()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  k_old text := to_char(old.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(old.name);
  k_new text := to_char(new.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(new.name);
  prev jsonb := coalesce(old.stage_info, '[]'::jsonb);
  nxt jsonb := coalesce(new.stage_info, '[]'::jsonb);
  src jsonb; n int; dest int; matches int; mapping int[] := '{}';
  tmp text; has_manual boolean;
begin
  if k_old is distinct from k_new then
    if exists (select 1 from public.stage_results where race_key = k_new) then raise exception 'etapas_con_resultados'; end if;
    update public.stage_results set race_key = k_new where race_key = k_old;
  end if;
  if prev = nxt or jsonb_array_length(prev) = 0 then return new; end if;
  for n in 1..jsonb_array_length(prev) loop
    has_manual := tg_table_name = 'races' and exists (
      select 1 from public.results r where r.race_id = new.id and (r.stage_positions->>(n-1)) is not null);
    if not has_manual and not exists (select 1 from public.stage_results where race_key = k_new and stage = n) then continue; end if;
    src := prev->(n-1);
    select count(*), min(i)::int into matches, dest
      from jsonb_array_elements(nxt) with ordinality as x(item,i) where item->>'sid' = src->>'sid';
    if matches = 0 then
      -- Fichas y móviles anteriores a la numeración estable.
      select count(*), min(i)::int into matches, dest
        from jsonb_array_elements(nxt) with ordinality as x(item,i)
       where item->>'date' = src->>'date' and item->>'name' = src->>'name';
    end if;
    if matches <> 1 or dest = any(mapping) or (nxt->(dest-1)->>'date')::date > current_date then
      raise exception 'etapas_con_resultados';
    end if;
    mapping[n] := dest;
  end loop;
  if cardinality(mapping) = 0 then return new; end if;
  -- Dos pasos evitan colisiones de la clave primaria al intercambiar dos etapas.
  tmp := gen_random_uuid()::text;
  update public.stage_results set race_key = tmp where race_key = k_new;
  update public.stage_results set race_key = k_new, stage = mapping[stage] where race_key = tmp;
  if tg_table_name = 'races' then
    update public.results r set stage_positions = (
      select jsonb_agg(r.stage_positions->(array_position(mapping, i)-1) order by i)
        from generate_series(1, jsonb_array_length(nxt)) i
    ) where r.race_id = new.id and r.stage_positions is not null;
  end if;
  return new;
end $$;
revoke all on function public.follow_stage_results() from public, anon, authenticated;
drop trigger if exists follow_stage_results on public.registrations;
create trigger follow_stage_results after update of name, date, stage_info on public.registrations
  for each row execute function public.follow_stage_results();
drop trigger if exists follow_stage_results on public.races;
create trigger follow_stage_results after update of name, date, stage_info on public.races
  for each row execute function public.follow_stage_results();


create or replace function public.auto_promote_registrations()
returns int language plpgsql security definer set search_path = public as $$
declare g registrations; v_race uuid; v_n int := 0;
begin
  perform set_config('app.skip_log', 'on', true);
  for g in select * from registrations r
            where not r.suspended and coalesce(r.end_date, r.date) < current_date - 7
              and exists (select 1 from registration_entries e where e.registration_id = r.id)
              and not exists (select 1 from registration_entries e where e.registration_id = r.id and e.self_position is null and not e.self_dnf)
            for update skip locked loop
    -- Revalidar bajo bloqueo por si otro móvil acaba de cambiar las respuestas.
    perform 1 from registration_entries where registration_id = g.id for update;
    if not found or exists (select 1 from registration_entries e where e.registration_id = g.id and e.self_position is null and not e.self_dnf)
      then continue; end if;
    insert into races (name, date, end_date, place, province, country, modality, notes, race_type, circuit, subtype, km, created_by, url, elevation, price, lat, lon, geo_key, stage_info, stages)
    values (g.name, g.date, g.end_date, g.place, g.province, g.country, g.modality, g.notes, g.race_type, g.circuit, g.subtype, g.km, g.created_by, g.url, g.elevation, g.price, g.lat, g.lon, g.geo_key, g.stage_info,
            (select jsonb_agg(x->>'name') from jsonb_array_elements(g.stage_info) x))
    returning id into v_race;
    insert into results (race_id, runner_id, runner_name, category, position, podium_type, self_reported, time_seconds, dnf)
    select v_race, e.runner_id, rn.name, e.category, e.self_position,
           case when e.self_position between 1 and 3 then coalesce(e.self_podium_type, 'suelta') else 'suelta' end, true,
           e.self_time_seconds, e.self_dnf
      from registration_entries e join runners rn on rn.id = e.runner_id
     where e.registration_id = g.id and (e.self_position is not null or e.self_dnf);
    delete from registrations where id = g.id;
    perform public.log_change('Sistema', 'race', v_race, 'auto_resultados', format('pasó sola a resultados: %s (%s)', g.name, g.date));
    v_n := v_n + 1;
  end loop;
  perform public.watch_cleanup();   -- quita las «candidatas» (de Por valorar) que ya nadie valora o que ya pasaron sin inscritos
  perform set_config('app.skip_log', 'off', true);
  return v_n;
end $$;

create or replace function public.stages_clean(p_stages jsonb, p_first date, p_last date)
returns jsonb language plpgsql volatile set search_path = public as $$
declare el jsonb; v_out jsonb := '[]'::jsonb; v_n int := 0; v_name text; v_date date; v_km numeric; v_ele int; v_item jsonb;
begin
  if p_stages is null or jsonb_typeof(p_stages) <> 'array' or jsonb_array_length(p_stages) = 0 then return null; end if;
  if p_last is null or p_last <= p_first then raise exception 'datos_no_validos'; end if;          -- solo carreras de varios días
  if jsonb_array_length(p_stages) > 30 then raise exception 'datos_no_validos'; end if;
  for el in select value from jsonb_array_elements(p_stages) loop
    v_n := v_n + 1;
    v_name := coalesce(nullif(left(btrim(coalesce(el->>'name', '')), 60), ''), 'Etapa ' || v_n);
    v_date := case when coalesce(el->>'date', '') ~ '^\d{4}-\d{2}-\d{2}$' then (el->>'date')::date end;
    if v_date is null or v_date < p_first or v_date > p_last then raise exception 'datos_no_validos'; end if;
    v_km := case when coalesce(el->>'km', '') ~ '^[0-9]{1,4}([.][0-9]+)?$' then round((el->>'km')::numeric, 1) end;
    if v_km is not null and not (v_km > 0 and v_km <= 1000) then v_km := null; end if;
    v_ele := case when coalesce(el->>'elevation', '') ~ '^[0-9]{1,5}$' then (el->>'elevation')::int end;
    if v_ele is not null and not (v_ele > 0 and v_ele <= 10000) then v_ele := null; end if;
    -- El id viaja con la etapa aunque cambie su número o nombre.
    v_item := jsonb_build_object('name', v_name, 'date', v_date, 'sid',
      case when (el->>'sid') ~* '^[a-f0-9-]{36}$' then el->>'sid' else gen_random_uuid()::text end);
    if exists (select 1 from jsonb_array_elements(v_out) old_stage where old_stage->>'sid' = v_item->>'sid') then raise exception 'datos_no_validos'; end if;
    if v_km is not null then v_item := v_item || jsonb_build_object('km', v_km); end if;
    if v_ele is not null then v_item := v_item || jsonb_build_object('elevation', v_ele); end if;
    v_out := v_out || jsonb_build_array(v_item);
  end loop;
  select jsonb_agg(x.value order by x.value->>'date', x.ord) into v_out from jsonb_array_elements(v_out) with ordinality as x(value, ord);   -- por día (y, en el mismo día, como se escribieron)
  return v_out;
end $$;

create or replace function public.runner_set_stage_result(p_code text, p_kind text, p_id uuid, p_stage int, p_position int, p_general int, p_time int)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_date date; v_name text; v_info jsonb; v_sd date; v_key text;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if p_kind = 'reg' then
    select date, name, stage_info into v_date, v_name, v_info from registrations where id = p_id for update;
    if not exists (select 1 from registration_entries where registration_id = p_id and runner_id = v_runner) then raise exception 'no_es_tuya' using errcode = '42501'; end if;
  elsif p_kind = 'race' then
    select date, name, stage_info into v_date, v_name, v_info from races where id = p_id for update;
    if not exists (select 1 from results where race_id = p_id and runner_id = v_runner) then raise exception 'no_es_tuya' using errcode = '42501'; end if;
  else raise exception 'tipo_no_valido'; end if;
  if v_date is null then raise exception 'no_existe'; end if;
  if v_info is null or jsonb_typeof(v_info) <> 'array' or p_stage is null or p_stage < 1 or p_stage > jsonb_array_length(v_info) then raise exception 'datos_no_validos'; end if;
  select (v_info->(p_stage - 1)->>'date')::date into v_sd;
  if v_sd > current_date then raise exception 'etapa_futura'; end if;                                   -- una etapa que aún no se ha corrido no tiene resultado
  if p_position is not null and p_position not between 1 and 9999 then raise exception 'datos_no_validos'; end if;
  if p_general is not null and p_general not between 1 and 9999 then raise exception 'datos_no_validos'; end if;
  if p_general < p_position then raise exception 'puesto_general_no_valido'; end if;
  if p_time is not null and p_time not between 1 and 86400 then raise exception 'datos_no_validos'; end if;
  perform public.assert_result_open(p_kind, p_id, v_runner);                                            -- publicado en redes: ya no se cambia
  v_key := to_char(v_date, 'YYYY-MM-DD') || '|' || public.cron_name_key(v_name);
  if p_position is null and p_general is null and p_time is null then
    delete from stage_results where race_key = v_key and runner_id = v_runner and stage = p_stage;
  else
    insert into stage_results (race_key, runner_id, stage, position, general_position, time_seconds) values (v_key, v_runner, p_stage, p_position, p_general, p_time)
    on conflict (race_key, runner_id, stage) do update set position = excluded.position, general_position = excluded.general_position, time_seconds = excluded.time_seconds, updated_at = now();
  end if;
end $$;

create or replace function public.runner_view(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me runners; v_year int := extract(year from current_date)::int; v_cfg jsonb;
begin
  select * into me from runners where code = p_code;
  if not found then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  perform public.auto_promote_registrations();   -- pasa solas a resultados las carreras ya disputadas con puestos
  select value -> v_year::text into v_cfg from settings where key = 'bonus';
  return jsonb_build_object(
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'category', me.category, 'medical_year', me.medical_year),
    'today', current_date,
    'payment_history', coalesce((select jsonb_agg(jsonb_build_object('name', a.race_name, 'date', a.race_date,
                           'paid_amount', a.paid_amount, 'paid_on', a.paid_at::date) order by a.race_date desc)
                           from runner_payment_archive a where a.runner_id = me.id), '[]'::jsonb),
    -- Temporada cerrada a mano (ajuste «bonus_cierre», p. ej. 2026): solo SU saldo fijado; null si el año no está cerrado.
    'bonus_closed', (select case when value ? v_year::text then coalesce(value -> v_year::text -> me.id::text, '{"saldo": 0}'::jsonb) end
                       from settings where key = 'bonus_cierre'),
    -- Su cierre de cada temporada cerrada a mano: {"2026": {carreras, saldo, contrato, ropa, total}} (solo lo suyo).
    'closings', (select jsonb_object_agg(e.key, e.value -> me.id::text) from settings s, jsonb_each(s.value) e
                  where s.key = 'bonus_cierre' and e.value ? me.id::text),
    -- Su bono de la temporada: solo lo suyo (sin la lista de quién es nuevo).
    -- Cada día de competición cuenta como una carrera (una de 3 días = 3).
    'bonus', jsonb_build_object(
      'year', v_year,
      -- Cuentan las carreras con resultados y también las inscripciones ya disputadas en las que el propio
      -- corredor ha puesto su puesto (aunque la dirección aún no las haya pasado a resultados).
      'done', (select coalesce(sum(coalesce(r.end_date - r.date, 0) + 1), 0)
                 from results x join races r on r.id = x.race_id
                where x.runner_id = me.id and (x.position is not null or x.dnf) and extract(year from r.date) = v_year)
            + (select coalesce(sum(coalesce(g.end_date - g.date, 0) + 1), 0)
                 from registration_entries e join registrations g on g.id = e.registration_id
                where e.runner_id = me.id and (e.self_position is not null or e.self_dnf) and not g.suspended and extract(year from g.date) = v_year),
      'planned', (select coalesce(sum(coalesce(g.end_date - g.date, 0) + 1), 0)
                    from registration_entries e join registrations g on g.id = e.registration_id
                   where e.runner_id = me.id and (e.self_position is null and not e.self_dnf) and not g.suspended and extract(year from g.date) = v_year),
      -- carreras suspendidas en las que estaba apuntado: cuentan para el mínimo, no para el bono
      'suspended', (select coalesce(sum(coalesce(g.end_date - g.date, 0) + 1), 0)
                      from registration_entries e join registrations g on g.id = e.registration_id
                     where e.runner_id = me.id and g.suspended and extract(year from g.date) = v_year),
      -- carreras extra por podios confirmados en la general final de un circuito (solo para el bono)
      'extra', (select count(distinct public.norm_name(c.circuit)) from circuit_podiums c where c.runner_id = me.id and c.year = v_year and c.status = 'confirmado')
               * coalesce((v_cfg ->> 'circuitExtra')::int, 4),
      'config', v_cfg - 'nuevos',
      'contract', me.contract,
      'nuevo', coalesce(me.contract = 'nuevo' or (me.contract is null and v_cfg -> 'nuevos' ? me.id::text), false)),
    'circuits', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'year', c.year, 'circuit', c.circuit, 'position', c.position,
                                   'scope', c.scope, 'status', c.status, 'by_runner', c.by_runner) order by c.year desc, c.created_at)
                            from circuit_podiums c where c.runner_id = me.id), '[]'::jsonb),
    -- Sus propias carreras con resultados (todas las temporadas), para su lista «Mis carreras».
    'my_results', coalesce((
      select jsonb_agg(jsonb_build_object(
               'race_id', r.id, 'name', r.name, 'date', r.date, 'end_date', r.end_date, 'place', r.place,
               'province', r.province, 'country', r.country, 'modality', r.modality, 'stages', r.stages, 'stage_info', r.stage_info,
               'race_type', r.race_type, 'circuit', r.circuit, 'subtype', r.subtype, 'km', r.km, 'elevation', r.elevation, 'price', r.price, 'lat', r.lat, 'lon', r.lon, 'geo_key', r.geo_key, 'notes', r.notes,
               'mine_created', r.created_by = me.id,
               'others', (select count(*) from results o where o.race_id = r.id and o.runner_id is distinct from me.id),
               'category', x.category, 'position', x.position, 'podium_type', x.podium_type,
               'stage_positions', coalesce(x.stage_positions, public.stage_results_arr(to_char(r.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(r.name), x.runner_id, 'position', jsonb_array_length(coalesce(r.stage_info, '[]'::jsonb)))), 'stage_times', public.stage_results_arr(to_char(r.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(r.name), x.runner_id, 'time', jsonb_array_length(coalesce(r.stage_info, '[]'::jsonb))), 'stage_general', public.stage_results_arr(to_char(r.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(r.name), x.runner_id, 'general', jsonb_array_length(coalesce(r.stage_info, '[]'::jsonb))), 'self_reported', x.self_reported, 'time_seconds', x.time_seconds, 'dnf', x.dnf)
             order by r.date desc, r.name)
        from results x join races r on r.id = x.race_id
       where x.runner_id = me.id), '[]'::jsonb),
    'registrations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'name', g.name, 'date', g.date, 'end_date', g.end_date, 'place', g.place,
               'mine_created', g.created_by = me.id, 'race_type', g.race_type, 'circuit', g.circuit, 'suspended', g.suspended, 'stage_info', g.stage_info, 'subtype', g.subtype, 'km', g.km, 'url', g.url, 'url_mine', coalesce(g.url_by = me.id, false), 'elevation', g.elevation, 'price', g.price, 'lat', g.lat, 'lon', g.lon, 'geo_key', g.geo_key,
               'my_result', (select jsonb_build_object('position', e.self_position, 'podium_type', e.self_podium_type, 'time_seconds', e.self_time_seconds, 'dnf', e.self_dnf)
                               from registration_entries e where e.registration_id = g.id and e.runner_id = me.id and (e.self_position is not null or e.self_dnf)),
               'province', g.province, 'country', g.country, 'modality', g.modality, 'notes', g.notes,
               'entries', coalesce((
                  select jsonb_agg(jsonb_build_object('runner_id', r.id, 'name', r.name, 'category', e.category,
                                     'car_cancelled', r.id = me.id and coalesce(e.car_cancelled, false),
                                     'paid', e.paid_at is not null, 'paid_amount', case when r.id = me.id then e.paid_amount end,
                                     'paid_on', case when r.id = me.id then e.paid_at::date end, 'joined_on', case when r.id = me.id then e.created_at::date end)
                                   order by r.name)
                    from registration_entries e join runners r on r.id = e.runner_id
                   where e.registration_id = g.id), '[]'::jsonb))
             order by g.date, g.name)
        from registrations g), '[]'::jsonb));
end $$;

create or replace function public.runner_streaks(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from runners where code = p_code) then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((
    with rws as (
      select res.runner_id, rc.date, coalesce(rc.end_date, rc.date) as last_day,
             ((res.position is not null or res.dnf) and exists (select 1 from chronicles c where c.race_key = to_char(rc.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(rc.name))) as complete
        from results res join races rc on rc.id = res.race_id where res.runner_id is not null
      union all
      select e.runner_id, g.date, coalesce(g.end_date, g.date),
             ((e.self_position is not null or e.self_dnf) and exists (select 1 from chronicles c where c.race_key = to_char(g.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(g.name)))
        from registration_entries e join registrations g on g.id = e.registration_id
       where coalesce(g.end_date, g.date) < current_date and not g.suspended
    ), br as (
      select runner_id, max(date) as d from rws where not complete and last_day < current_date - 7 group by runner_id
    ), st as (
      select r.id, r.name, (select count(*) from rws x where x.runner_id = r.id and x.complete
                              and x.date > coalesce((select b.d from br b where b.runner_id = r.id), date '1900-01-01'))::int as n
        from runners r
    )
    select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'streak', n) order by n desc, name) from st where n > 0), '[]'::jsonb);
end $$;

create or replace function public.runner_set_suspended(p_code text, p_id uuid, p_suspended boolean)
returns void language plpgsql security invoker set search_path = public as $$
begin
  perform public.require_admin();
  update registrations set suspended = coalesce(p_suspended, false) where id = p_id;
  if not found then raise exception 'no_existe'; end if;
end $$;

create or replace function public.runner_report_result(p_code text, p_kind text, p_id uuid, p_position int,
                                                       p_category text, p_podium_type text, p_time int default null, p_dnf boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_who text; v_old int; v_dnf boolean := coalesce(p_dnf, false);
        v_pos int := case when coalesce(p_dnf, false) then null else p_position end;
        v_time int := case when coalesce(p_dnf, false) then null else p_time end;
        v_pod text := case when not coalesce(p_dnf, false) and p_position between 1 and 3 then coalesce(nullif(p_podium_type,''), 'suelta') else null end;
begin
  select id, name into v_runner, v_who from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if not v_dnf and (p_position is null or p_position < 1 or p_position > 999) then raise exception 'puesto_no_valido'; end if;
  if v_time is not null and (v_time < 1 or v_time > 3600000) then raise exception 'tiempo_no_valido'; end if;  -- segundos: de 1 s a 1000 h
  if p_kind = 'reg' then
    if exists (select 1 from registrations where id = p_id and suspended) then raise exception 'carrera_suspendida'; end if;
    if not exists (select 1 from registration_entries e join registrations g on g.id = e.registration_id
                    where e.registration_id = p_id and e.runner_id = v_runner and g.date <= current_date) then
      raise exception 'no_es_tuya' using errcode = '42501';
    end if;
    if exists (select 1 from registrations where id = p_id and end_date > current_date) then raise exception 'vuelta_en_curso'; end if;
    select self_position into v_old from registration_entries where registration_id = p_id and runner_id = v_runner;
    perform public.assert_result_open('reg', p_id, v_runner);
    update registration_entries set self_position = v_pos, self_dnf = v_dnf, self_podium_type = v_pod, self_reported_at = now(), self_time_seconds = v_time,
           self_general_position = case when v_dnf then null else self_general_position end,
           category = coalesce(nullif(p_category, ''), category)
     where registration_id = p_id and runner_id = v_runner;
    perform public.log_change(v_who, 'result', p_id, 'resultado',
      case when v_dnf then format('marcó que abandonó en %s', (select name from registrations where id = p_id))
           when v_old is null then format('puso su resultado: %sº en %s', p_position, (select name from registrations where id = p_id))
           else format('cambió su resultado: %sº → %sº en %s', v_old, p_position, (select name from registrations where id = p_id)) end);
  elsif p_kind = 'race' then
    if not exists (select 1 from results where race_id = p_id and runner_id = v_runner) then
      raise exception 'no_es_tuya' using errcode = '42501';
    end if;
    if exists (select 1 from races where id = p_id and end_date > current_date) then raise exception 'vuelta_en_curso'; end if;
    select position into v_old from results where race_id = p_id and runner_id = v_runner;
    perform public.assert_result_open('race', p_id, v_runner);
    update results set position = v_pos, dnf = v_dnf, podium_type = coalesce(v_pod, 'suelta'), self_reported = true, time_seconds = v_time,
           general_position = case when v_dnf then null else general_position end,
           category = coalesce(nullif(p_category, ''), category)
     where race_id = p_id and runner_id = v_runner;
    perform public.log_change(v_who, 'result', p_id, 'resultado',
      case when v_dnf then format('marcó que abandonó en %s', (select name from races where id = p_id))
           when v_old is null then format('puso su resultado: %sº en %s', p_position, (select name from races where id = p_id))
           else format('cambió su resultado: %sº → %sº en %s', v_old, p_position, (select name from races where id = p_id)) end);
  else
    raise exception 'tipo_no_valido';
  end if;
  delete from correction_requests where runner_id = v_runner and target_id = p_id and status = 'pendiente';
  perform public.relay_share_result(v_runner, p_kind, p_id);
end $$;

create or replace function public.runner_join_race(p_code text, p_race uuid, p_category text)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_name text;
begin
  select id, name into v_runner, v_name from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if not exists (select 1 from races where id = p_race and coalesce(end_date, date) <= current_date and date >= make_date(extract(year from current_date)::int - 1, 1, 1)) then
    raise exception 'inscripcion_cerrada';
  end if;
  insert into results (race_id, runner_id, runner_name, category)
  values (p_race, v_runner, v_name, nullif(p_category, ''))
  on conflict (race_id, runner_id) do nothing;
  if found then
    perform public.log_change(v_name, 'result', p_race, 'la_hizo', format('se añadió a %s (la hizo)', (select name from races where id = p_race)));
  end if;
end $$;

create or replace function public.resolve_correction(p_id uuid, p_accept boolean, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
declare c correction_requests; n int := 0; v_pod text; v_name text;
begin
  perform public.require_admin();
  select * into c from correction_requests where id = p_id and status = 'pendiente' for update;
  if not found then raise exception 'no_existe'; end if;
  select name into v_name from runners where id = c.runner_id;
  if p_accept then
    v_pod := case when c.new_position between 1 and 3 then coalesce(c.new_podium_type, 'suelta') end;
    if c.kind = 'reg' then
      update registration_entries set self_position = c.new_position, self_dnf = false, self_podium_type = v_pod, category = coalesce(c.new_category, category)
       where registration_id = c.target_id and runner_id = c.runner_id;
      get diagnostics n = row_count;
    end if;
    if n = 0 then   -- ya pasó a resultados: se corrige en la carrera
      update results set position = c.new_position, dnf = false, podium_type = coalesce(v_pod, 'suelta'), category = coalesce(c.new_category, category), self_reported = true
       where runner_id = c.runner_id
         and race_id = case when c.kind = 'race' then c.target_id
                            else (select id from races where name = c.race_name and date = c.race_date limit 1) end;
      get diagnostics n = row_count;
    end if;
    if n = 0 then raise exception 'no_existe'; end if;
  end if;
  update correction_requests set status = case when p_accept then 'aceptada' else 'rechazada' end,
         reply = nullif(left(btrim(coalesce(p_reply, '')), 300), ''), resolved_at = now() where id = p_id;
  perform public.log_change('Dirección', 'result', c.target_id, 'correccion',
    format('%s la corrección de %s en %s: %sº → %sº', case when p_accept then 'aceptó' else 'rechazó' end, v_name, c.race_name, c.old_position, c.new_position));
end $$;

create or replace function public.runner_leave(p_code text, p_registration uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  -- una ya pasada solo si aún no ha puesto su resultado
  if not exists (select 1 from registrations g where g.id = p_registration and g.date >= make_date(extract(year from current_date)::int - 1, 1, 1)
                   and (g.date >= current_date or not exists (select 1 from registration_entries e where e.registration_id = g.id
                                                                and e.runner_id = v_runner and (e.self_position is not null or e.self_dnf)))) then
    raise exception 'inscripcion_cerrada';
  end if;
  delete from registration_entries where registration_id = p_registration and runner_id = v_runner;
end $$;

create or replace function public.runner_plan_save(p_code text, p_key text, p_name text, p_date date, p_priority int, p_hotel boolean, p_hotel_name text,
                                                    p_booked_on date, p_check_in date, p_check_out date, p_rooms int, p_price numeric, p_platform text,
                                                    p_free_cancel boolean, p_cancel_until date, p_notes text, p_town text default null, p_ref text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_hotel boolean := coalesce(p_hotel, false);
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if p_key is null or length(p_key) not between 3 and 200 or length(coalesce(p_name, '')) > 200 then raise exception 'datos_no_validos'; end if;
  if p_priority is not null and p_priority not between 1 and 3 then raise exception 'datos_no_validos'; end if;
  if p_priority is null and not v_hotel and nullif(trim(coalesce(p_notes, '')), '') is null then
    delete from runner_race_plan where runner_id = v_runner and race_key = p_key;
    return;
  end if;
  if (select count(*) from runner_race_plan where runner_id = v_runner) >= 300 and not exists (select 1 from runner_race_plan where runner_id = v_runner and race_key = p_key) then raise exception 'demasiados'; end if;
  insert into runner_race_plan (runner_id, race_key, race_name, race_date, priority, hotel, hotel_name, booked_on, check_in, check_out, rooms, price, platform, free_cancel, cancel_until, notes, hotel_town, booking_ref, updated_at)
  values (v_runner, p_key, coalesce(nullif(trim(p_name), ''), 'Carrera'), p_date, p_priority::smallint, v_hotel,
          case when v_hotel then nullif(trim(p_hotel_name), '') end, case when v_hotel then p_booked_on end, case when v_hotel then p_check_in end, case when v_hotel then p_check_out end,
          case when v_hotel then p_rooms::smallint end, case when v_hotel then p_price end, case when v_hotel then nullif(trim(p_platform), '') end,
          case when v_hotel then p_free_cancel end, case when v_hotel and p_free_cancel then p_cancel_until end, nullif(trim(p_notes), ''), case when v_hotel then nullif(trim(p_town), '') end, case when v_hotel then nullif(trim(p_ref), '') end, now())
  on conflict (runner_id, race_key) do update set race_name = excluded.race_name, race_date = excluded.race_date, priority = excluded.priority, hotel = excluded.hotel,
    hotel_name = excluded.hotel_name, booked_on = excluded.booked_on, check_in = excluded.check_in, check_out = excluded.check_out, rooms = excluded.rooms, price = excluded.price,
    platform = excluded.platform, free_cancel = excluded.free_cancel, cancel_until = excluded.cancel_until, notes = excluded.notes, hotel_town = excluded.hotel_town, booking_ref = excluded.booking_ref, updated_at = now(),
    rescheduled_from = null, price_pp = case when excluded.hotel then runner_race_plan.price_pp end;
  if not v_hotel then delete from runner_plan_share where owner_id = v_runner and race_key = p_key; end if;
end $$;

create or replace function public.runner_plans(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'date') from (
      select jsonb_build_object('key', p.race_key, 'name', p.race_name, 'date', p.race_date, 'rescheduled_from', p.rescheduled_from, 'priority', p.priority, 'hotel', p.hotel, 'hotel_name', p.hotel_name, 'hotel_town', p.hotel_town, 'booking_ref', p.booking_ref,
               'booked_on', p.booked_on, 'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms, 'price', p.price, 'price_pp', p.price_pp, 'platform', p.platform,
               'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until, 'notes', p.notes,
               'shared', coalesce((select jsonb_agg(jsonb_build_object('id', s.runner_id, 'name', r.name) order by r.name) from runner_plan_share s join runners r on r.id = s.runner_id
                                    where s.owner_id = p.runner_id and s.race_key = p.race_key), '[]'::jsonb)) as x
        from runner_race_plan p where p.runner_id = v_runner
      union all
      select jsonb_build_object('key', p.race_key, 'name', p.race_name, 'date', p.race_date, 'rescheduled_from', p.rescheduled_from, 'hotel', true, 'hotel_name', p.hotel_name, 'hotel_town', p.hotel_town, 'booked_on', p.booked_on,
               'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms,
               'price', coalesce(p.price_pp, round(p.price / (1 + (select count(*) from runner_plan_share q where q.owner_id = p.runner_id and q.race_key = p.race_key)), 2)),
               'platform', p.platform, 'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until, 'shared_by', jsonb_build_object('id', p.runner_id, 'name', o.name))
        from runner_plan_share s join runner_race_plan p on p.runner_id = s.owner_id and p.race_key = s.race_key join runners o on o.id = p.runner_id
       where s.runner_id = v_runner and p.hotel
    ) t), '[]'::jsonb);
end $$;

create or replace function public.runner_cars(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from runners where code = p_code) then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', o.id, 'reg', o.registration_id, 'driver_id', o.driver_id, 'driver', d.name,
             'seats', o.seats, 'from', o.from_place, 'depart', o.depart, 'note', o.note,
             'riders', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name)
                                   from car_riders cr join runners r on r.id = cr.runner_id where cr.offer_id = o.id), '[]'::jsonb))
           order by o.created_at)
      from car_offers o join runners d on d.id = o.driver_id join registrations g on g.id = o.registration_id
     where coalesce(g.end_date,g.date) >= current_date - 1), '[]'::jsonb);
end $$;

create or replace function public.runner_car_save(p_code text, p_reg uuid, p_seats int, p_from text, p_depart text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v uuid; n int;
begin
  select id into v from runners where code = p_code;
  if v is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if not exists (select 1 from registration_entries where registration_id = p_reg and runner_id = v) then raise exception 'no_inscrito'; end if;
  if exists (select 1 from registrations where id = p_reg and (suspended or coalesce(end_date,date) < current_date)) then raise exception 'carrera_cerrada'; end if;
  if p_seats is null or p_seats < 1 or p_seats > 8 then raise exception 'datos_no_validos'; end if;
  select count(*) into n from car_riders cr join car_offers o on o.id = cr.offer_id where o.registration_id = p_reg and o.driver_id = v;
  if p_seats < n then raise exception 'plazas_ocupadas'; end if;
  delete from car_riders where registration_id = p_reg and runner_id = v;
  update registration_entries set car_cancelled = null where registration_id = p_reg and runner_id = v and car_cancelled;
  insert into car_offers (registration_id, driver_id, seats, from_place, depart, note)
  values (p_reg, v, p_seats, nullif(left(btrim(coalesce(p_from, '')), 60), ''), nullif(left(btrim(coalesce(p_depart, '')), 30), ''), nullif(left(btrim(coalesce(p_note, '')), 80), ''))
  on conflict (registration_id, driver_id) do update set seats = excluded.seats, from_place = excluded.from_place, depart = excluded.depart, note = excluded.note;
end $$;

create or replace function public.runner_car_join(p_code text, p_offer uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v uuid; o car_offers; n int;
begin
  select id into v from runners where code = p_code;
  if v is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  select * into o from car_offers where id = p_offer for update;
  if not found then raise exception 'no_existe'; end if;
  if o.driver_id = v or exists (select 1 from car_offers where registration_id = o.registration_id and driver_id = v) then raise exception 'ya_conduces'; end if;
  if not exists (select 1 from registration_entries where registration_id = o.registration_id and runner_id = v) then raise exception 'no_inscrito'; end if;
  if exists (select 1 from registrations where id = o.registration_id and (suspended or coalesce(end_date,date) < current_date)) then raise exception 'carrera_cerrada'; end if;
  select count(*) into n from car_riders where offer_id = p_offer and runner_id <> v;
  if n >= o.seats then raise exception 'coche_lleno'; end if;
  delete from car_riders where registration_id = o.registration_id and runner_id = v and offer_id <> p_offer;
  update registration_entries set car_cancelled = null where registration_id = o.registration_id and runner_id = v and car_cancelled;
  insert into car_riders (offer_id, registration_id, runner_id) values (p_offer, o.registration_id, v) on conflict do nothing;
end $$;

create or replace function public.runner_watch_save(p_code text, p_id uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_runner uuid; v_id uuid;
  v_name text := btrim(regexp_replace(coalesce(p_data->>'name',''), '\s+', ' ', 'g'));
  v_date date := nullif(p_data->>'date','')::date;
  v_end date := nullif(nullif(p_data->>'end_date',''), p_data->>'date')::date;
  v_deadline date := nullif(p_data->>'deadline','')::date;
  v_circuit text := nullif(left(btrim(p_data->>'circuit'), 120), '');
  v_url text := nullif(btrim(coalesce(p_data->>'url','')), '');
  v_price numeric := nullif(btrim(coalesce(p_data->>'price','')), '')::numeric;
  v_km numeric := nullif(btrim(coalesce(p_data->>'km','')), '')::numeric;
  v_elev int := nullif(btrim(coalesce(p_data->>'elevation','')), '')::int;
  v_mod text := coalesce(nullif(p_data->>'modality',''), 'Carretera');
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if length(v_name) < 3 or length(v_name) > 120 then raise exception 'nombre_no_valido'; end if;
  if v_date is null or v_date < make_date(extract(year from current_date)::int - 1, 1, 1) or v_date > current_date + 730 then raise exception 'fecha_no_valida'; end if;
  if v_end is not null and (v_end < v_date or v_end > v_date + 30) then raise exception 'fecha_no_valida'; end if;
  if v_deadline is not null and (v_deadline > v_date or v_deadline < v_date - 730) then raise exception 'plazo_no_valido'; end if;
  if v_url is not null and (length(v_url) > 500 or v_url !~* '^https?://[^[:space:]]+$') then raise exception 'enlace_web_no_valido'; end if;
  if v_price is not null and (v_price < 0 or v_price > 10000) then raise exception 'precio_no_valido'; end if;
  if v_km is not null and (v_km <= 0 or v_km > 1000) then raise exception 'km_no_validos'; end if;
  if v_elev is not null and (v_elev <= 0 or v_elev > 10000) then raise exception 'desnivel_no_valido'; end if;
  if v_mod not in ('Carretera','BTT','Gravel','Ciclocross','Pista','Otra') then raise exception 'modalidad_no_valida'; end if;
  if p_id is null then
    select id into v_id from runner_watch where runner_id = v_runner and date = v_date and public.norm_name(name) = public.norm_name(v_name) limit 1;
    if v_id is not null then return v_id; end if;
    if (select count(*) from runner_watch where runner_id = v_runner) >= 60 then raise exception 'demasiadas_guardadas'; end if;
    insert into runner_watch (runner_id, name, circuit, date, end_date, place, province, country, modality, subtype, km, url, price, deadline, notes, elevation)
    values (v_runner, v_name, v_circuit, v_date, v_end, nullif(left(btrim(coalesce(p_data->>'place','')), 120), ''), nullif(left(btrim(coalesce(p_data->>'province','')), 60), ''),
            nullif(left(btrim(coalesce(p_data->>'country','')), 60), ''), v_mod, nullif(left(btrim(coalesce(p_data->>'subtype','')), 40), ''), v_km, v_url, v_price, v_deadline,
            nullif(left(btrim(coalesce(p_data->>'notes','')), 500), ''), v_elev)
    returning id into v_id;
    if coalesce(p_data->>'notes','') not like '📅 Fecha por confirmar%' then   -- fecha estimada del año siguiente: no se publica en Carreras hasta que se confirme
    perform public.watch_publish(v_runner, v_name, v_date, v_end, nullif(left(btrim(coalesce(p_data->>'place','')), 120), ''), nullif(left(btrim(coalesce(p_data->>'province','')), 60), ''),
                                   nullif(left(btrim(coalesce(p_data->>'country','')), 60), ''), v_mod, nullif(left(btrim(coalesce(p_data->>'subtype','')), 30), ''), v_km, v_url, v_elev, v_price);
    end if;
  else
    update runner_watch set name = v_name, circuit = case when p_data ? 'circuit' then v_circuit else circuit end, date = v_date, end_date = v_end, place = nullif(left(btrim(coalesce(p_data->>'place','')), 120), ''),
           province = nullif(left(btrim(coalesce(p_data->>'province','')), 60), ''), country = nullif(left(btrim(coalesce(p_data->>'country','')), 60), ''), modality = v_mod,
           subtype = nullif(left(btrim(coalesce(p_data->>'subtype','')), 40), ''), km = v_km, url = v_url, price = v_price, deadline = v_deadline,
           notes = nullif(left(btrim(coalesce(p_data->>'notes','')), 500), ''), elevation = v_elev
     where id = p_id and runner_id = v_runner returning id into v_id;
    if v_id is null then raise exception 'no_encontrada'; end if;
    if coalesce(p_data->>'notes','') not like '📅 Fecha por confirmar%' then   -- fecha estimada del año siguiente: no se publica en Carreras hasta que se confirme
    perform public.watch_publish(v_runner, v_name, v_date, v_end, nullif(left(btrim(coalesce(p_data->>'place','')), 120), ''), nullif(left(btrim(coalesce(p_data->>'province','')), 60), ''),
                                   nullif(left(btrim(coalesce(p_data->>'country','')), 60), ''), v_mod, nullif(left(btrim(coalesce(p_data->>'subtype','')), 30), ''), v_km, v_url, v_elev, v_price);
    end if;
    perform public.watch_cleanup();
  end if;
  -- Solo completar candidatas sin inscritos. Una ficha ya confirmada la mantiene su responsable.
  if v_circuit is not null and coalesce(p_data->>'notes','') not like '📅 Fecha por confirmar%' then
    update registrations set race_type = 'circuito', circuit = v_circuit
     where date = v_date and candidate and circuit is null and public.norm_name(name) = public.norm_name(v_name)
       and not exists (select 1 from registration_entries e where e.registration_id = registrations.id);
  end if;
  return v_id;
end $$;

create or replace function public.runner_clothing_save(p_code text, p_line text, p_lines jsonb, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r runners; l clothing_lines; o_id uuid; x record; it clothing_items; n int; quote jsonb;
begin
  select * into r from runners where code = p_code for update;
  if not found then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  select * into l from clothing_lines where line = p_line for share;
  if not found then raise exception 'datos_no_validos'; end if;
  if jsonb_typeof(p_lines) = 'object' then
    quote := p_lines;
    if (quote->>'campaign') is distinct from l.campaign or (quote->>'contract') is distinct from r.contract then
      raise exception 'catalogo_modificado';
    end if;
    p_lines := quote->'lines';
  end if;
  if not l.is_open or (l.deadline is not null and l.deadline < current_date) then raise exception 'pedido_cerrado'; end if;
  perform 1 from clothing_orders where runner_id = r.id and line = p_line and campaign = l.campaign for update;
  if exists (select 1 from clothing_orders where runner_id = r.id and line = p_line and campaign = l.campaign and paid) then raise exception 'pedido_pagado'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 60 then raise exception 'datos_no_validos'; end if;

  create temp table if not exists _cl (item uuid, size text, qty int, included boolean) on commit drop;
  delete from _cl where true;   -- la base rechaza un DELETE sin WHERE (pg-safeupdate)
  insert into _cl select x2.item, btrim(x2.size), x2.qty, coalesce(x2.included, false)
    from jsonb_to_recordset(p_lines) as x2(item uuid, size text, qty int, included boolean);
  if exists (select 1 from _cl where item is null or size is null or qty is null or qty < 1 or qty > 20) then raise exception 'datos_no_validos'; end if;

  if not exists (select 1 from _cl) then   -- anular
    delete from clothing_orders where runner_id = r.id and line = p_line and campaign = l.campaign;
    return;
  end if;
  for x in select item, sum(qty) filter (where included) as inc, sum(qty) filter (where not included) as ext from _cl group by item loop
    select * into it from clothing_items where id = x.item for share;
    if quote is not null and (not found or not it.active or (quote->'prices'->(x.item::text)) is distinct from to_jsonb(it.price)) then
      raise exception 'catalogo_modificado';
    end if;
    if not found or it.line <> p_line or not it.active then raise exception 'prenda_no_valida'; end if;
    if coalesce(x.inc, 0) > public.clothing_allowance(it, r.contract) then raise exception 'incluidas_de_mas'; end if;
    if coalesce(x.ext, 0) > it.max_extra then raise exception 'demasiadas_unidades'; end if;
  end loop;
  select count(*) into n from _cl c join clothing_items i on i.id = c.item where not (c.size = any(i.sizes));
  if n > 0 then raise exception 'talla_no_valida'; end if;

  insert into clothing_orders (runner_id, line, campaign, note)
  values (r.id, p_line, l.campaign, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
  on conflict (runner_id, line, campaign) do update set note = excluded.note, updated_at = now()
  returning id into o_id;
  delete from clothing_order_lines where order_id = o_id;
  insert into clothing_order_lines (order_id, item_id, size, qty, included, unit_price)
  select o_id, c.item, c.size, sum(c.qty), c.included, case when c.included then 0 else i.price end
    from _cl c join clothing_items i on i.id = c.item group by c.item, c.size, c.included, i.price;

  -- la talla pedida pasa a la ficha del corredor (Maillot / Culot / Calcetines)
  update runners set
    kit_jersey = coalesce((select c.size from _cl c join clothing_items i on i.id = c.item where i.kit_col = 'kit_jersey' order by c.included desc limit 1), kit_jersey),
    kit_bibs   = coalesce((select c.size from _cl c join clothing_items i on i.id = c.item where i.kit_col = 'kit_bibs' order by c.included desc limit 1), kit_bibs),
    kit_socks  = coalesce((select c.size from _cl c join clothing_items i on i.id = c.item where i.kit_col = 'kit_socks' order by c.included desc limit 1), kit_socks)
  where id = r.id;
end $$;

create or replace function public.promote_registration_internal(p_id uuid, p_actor text default 'Dirección')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_race uuid;
begin
  perform 1 from registrations where id = p_id for update;
  if not found then raise exception 'no_existe'; end if;
  if exists (select 1 from registrations where id = p_id and end_date > current_date)
     and exists (select 1 from registration_entries where registration_id = p_id) then
    raise exception 'vuelta_en_curso';
  end if;
  if exists (select 1 from registrations where id = p_id and suspended) then raise exception 'carrera_suspendida'; end if;
  perform set_config('app.skip_log', 'on', true);
  insert into races (name, date, end_date, place, province, country, modality, notes, race_type, circuit, subtype, km, created_by, url, elevation, price, lat, lon, geo_key, stage_info, stages)
  select name, date, end_date, place, province, country, modality, notes, race_type, circuit, subtype, km, created_by, url, elevation, price, lat, lon, geo_key, stage_info,
         (select jsonb_agg(x->>'name') from jsonb_array_elements(stage_info) x) from registrations where id = p_id
  returning id into v_race;
  if v_race is null then raise exception 'no_existe'; end if;
  insert into results (race_id, runner_id, runner_name, category, position, podium_type, self_reported, time_seconds, dnf)
  select v_race, e.runner_id, r.name, e.category, e.self_position,
         case when e.self_position between 1 and 3 then coalesce(e.self_podium_type, 'suelta') else 'suelta' end,
         (e.self_position is not null or e.self_dnf),
         e.self_time_seconds, e.self_dnf
    from registration_entries e join runners r on r.id = e.runner_id
   where e.registration_id = p_id;
  perform public.log_change(p_actor, 'race', v_race, 'a_resultados', format('pasó a resultados: %s', (select name from races where id = v_race)));
  delete from registrations where id = p_id;
  perform set_config('app.skip_log', 'off', true);
  return v_race;
end $$;
commit;
