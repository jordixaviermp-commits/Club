-- Hotel compartido: quien reserva (el titular) etiqueta a los compañeros que comparten habitación y a ellos les sale la reserva sin meterla dos veces.
-- Solo el titular edita o borra; cada etiquetado puede quitarse. La prioridad y las notas siguen siendo de cada uno. UN trozo por bloque; se puede repetir.
alter table public.runner_race_plan add column if not exists price_pp numeric(8,2) check (price_pp is null or price_pp between 0 and 99999);

create table if not exists public.runner_plan_share (
  owner_id uuid not null,
  race_key text not null,
  runner_id uuid not null references public.runners(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, race_key, runner_id),
  foreign key (owner_id, race_key) references public.runner_race_plan(runner_id, race_key) on delete cascade,
  check (runner_id <> owner_id)
);
create index if not exists runner_plan_share_runner on public.runner_plan_share (runner_id);
alter table public.runner_plan_share enable row level security;
drop policy if exists admin_all on public.runner_plan_share;
create policy admin_all on public.runner_plan_share for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.runner_plan_share from anon, public;
grant select, insert, update, delete on public.runner_plan_share to authenticated;

-- Quita el hotel (y a quienes lo compartían) cuando la reserva deja de tener hotel
create or replace function public.runner_plan_save(p_code text, p_key text, p_name text, p_date date, p_priority int, p_hotel boolean, p_hotel_name text,
                                                    p_booked_on date, p_check_in date, p_check_out date, p_rooms int, p_price numeric, p_platform text,
                                                    p_free_cancel boolean, p_cancel_until date, p_notes text)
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
  insert into runner_race_plan (runner_id, race_key, race_name, race_date, priority, hotel, hotel_name, booked_on, check_in, check_out, rooms, price, platform, free_cancel, cancel_until, notes, updated_at)
  values (v_runner, p_key, coalesce(nullif(trim(p_name), ''), 'Carrera'), p_date, p_priority::smallint, v_hotel,
          case when v_hotel then nullif(trim(p_hotel_name), '') end, case when v_hotel then p_booked_on end, case when v_hotel then p_check_in end, case when v_hotel then p_check_out end,
          case when v_hotel then p_rooms::smallint end, case when v_hotel then p_price end, case when v_hotel then nullif(trim(p_platform), '') end,
          case when v_hotel then p_free_cancel end, case when v_hotel and p_free_cancel then p_cancel_until end, nullif(trim(p_notes), ''), now())
  on conflict (runner_id, race_key) do update set race_name = excluded.race_name, race_date = excluded.race_date, priority = excluded.priority, hotel = excluded.hotel,
    hotel_name = excluded.hotel_name, booked_on = excluded.booked_on, check_in = excluded.check_in, check_out = excluded.check_out, rooms = excluded.rooms, price = excluded.price,
    platform = excluded.platform, free_cancel = excluded.free_cancel, cancel_until = excluded.cancel_until, notes = excluded.notes, updated_at = now(),
    price_pp = case when excluded.hotel then runner_race_plan.price_pp end;
  if not v_hotel then delete from runner_plan_share where owner_id = v_runner and race_key = p_key; end if;
end $$;
grant execute on function public.runner_plan_save(text, text, text, date, int, boolean, text, date, date, date, int, numeric, text, boolean, date, text) to anon, authenticated;

-- El titular fija con quién comparte (la lista sustituye a la anterior) y, si quiere, el precio por persona
create or replace function public.runner_plan_share_set(p_code text, p_key text, p_runner_ids uuid[], p_price_pp numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; ids uuid[];
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if not exists (select 1 from runner_race_plan where runner_id = v_runner and race_key = p_key and hotel) then raise exception 'sin_hotel'; end if;
  if p_price_pp is not null and p_price_pp not between 0 and 99999 then raise exception 'datos_no_validos'; end if;
  select coalesce(array_agg(distinct r.id), '{}') into ids from runners r where r.id = any(coalesce(p_runner_ids, '{}')) and r.id <> v_runner;
  if cardinality(ids) > 8 then raise exception 'demasiados'; end if;
  delete from runner_plan_share where owner_id = v_runner and race_key = p_key and runner_id <> all(ids);
  insert into runner_plan_share (owner_id, race_key, runner_id) select v_runner, p_key, x from unnest(ids) x on conflict do nothing;
  update runner_race_plan set price_pp = p_price_pp, updated_at = now() where runner_id = v_runner and race_key = p_key;
end $$;
grant execute on function public.runner_plan_share_set(text, text, uuid[], numeric) to anon, authenticated;

-- Un etiquetado se quita de la reserva compartida
create or replace function public.runner_plan_unshare(p_code text, p_owner uuid, p_key text)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  delete from runner_plan_share where owner_id = p_owner and race_key = p_key and runner_id = v_runner;
end $$;
grant execute on function public.runner_plan_unshare(text, uuid, text) to anon, authenticated;

-- Mis planes: los míos (con quién comparto) y las reservas donde me han etiquetado (sin prioridad ni notas del titular; el precio es el mío por persona)
create or replace function public.runner_plans(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'date') from (
      select jsonb_build_object('key', p.race_key, 'name', p.race_name, 'date', p.race_date, 'priority', p.priority, 'hotel', p.hotel, 'hotel_name', p.hotel_name,
               'booked_on', p.booked_on, 'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms, 'price', p.price, 'price_pp', p.price_pp, 'platform', p.platform,
               'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until, 'notes', p.notes,
               'shared', coalesce((select jsonb_agg(jsonb_build_object('id', s.runner_id, 'name', r.name) order by r.name) from runner_plan_share s join runners r on r.id = s.runner_id
                                    where s.owner_id = p.runner_id and s.race_key = p.race_key), '[]'::jsonb)) as x
        from runner_race_plan p where p.runner_id = v_runner
      union all
      select jsonb_build_object('key', p.race_key, 'name', p.race_name, 'date', p.race_date, 'hotel', true, 'hotel_name', p.hotel_name, 'booked_on', p.booked_on,
               'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms,
               'price', coalesce(p.price_pp, round(p.price / (1 + (select count(*) from runner_plan_share q where q.owner_id = p.runner_id and q.race_key = p.race_key)), 2)),
               'platform', p.platform, 'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until, 'shared_by', jsonb_build_object('id', p.runner_id, 'name', o.name))
        from runner_plan_share s join runner_race_plan p on p.runner_id = s.owner_id and p.race_key = s.race_key join runners o on o.id = p.runner_id
       where s.runner_id = v_runner and p.hotel
    ) t), '[]'::jsonb);
end $$;
grant execute on function public.runner_plans(text) to anon, authenticated;

-- Los hoteles del club: uno por reserva, con quienes la comparten; el precio que se ve es el de cada persona (el total solo lo ve el titular)
create or replace function public.runner_lodging_team(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', p.race_key, 'runner_id', p.runner_id, 'name', r.name,
                     'with', coalesce((select jsonb_agg(o.name order by o.name) from runner_plan_share s join runners o on o.id = s.runner_id where s.owner_id = p.runner_id and s.race_key = p.race_key), '[]'::jsonb),
                     'hotel_name', p.hotel_name, 'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms,
                     'price', coalesce(p.price_pp, round(p.price / (1 + (select count(*) from runner_plan_share q where q.owner_id = p.runner_id and q.race_key = p.race_key)), 2)),
                     'platform', p.platform, 'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until) order by p.race_date nulls last, r.name)
                   from runner_race_plan p join runners r on r.id = p.runner_id
                   where p.hotel and p.runner_id <> v_runner and coalesce(p.race_date, current_date) >= current_date - 14
                     and not exists (select 1 from runner_plan_share s where s.owner_id = p.runner_id and s.race_key = p.race_key and s.runner_id = v_runner)), '[]'::jsonb);
end $$;
grant execute on function public.runner_lodging_team(text) to anon, authenticated;
