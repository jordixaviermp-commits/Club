-- Plan personal de cada carrera: prioridad (1, 2 o 3) y alojamiento (hotel, fechas, precio, plataforma y si se cancela gratis).
-- Es de cada corredor; los compañeros solo ven el HOTEL de los demás (nombre, fechas, habitaciones, precio y plataforma), nunca la prioridad ni las notas. UN solo trozo; se puede repetir.
create table if not exists public.runner_race_plan (
  runner_id uuid not null references public.runners(id) on delete cascade,
  race_key text not null check (length(race_key) between 3 and 200),
  race_name text not null check (length(race_name) <= 200),
  race_date date,
  priority smallint check (priority is null or priority between 1 and 3),
  hotel boolean not null default false,
  hotel_name text check (hotel_name is null or length(hotel_name) <= 120),
  booked_on date,
  check_in date,
  check_out date,
  rooms smallint check (rooms is null or rooms between 1 and 20),
  price numeric(8,2) check (price is null or price between 0 and 99999),
  platform text check (platform is null or length(platform) <= 80),
  free_cancel boolean,
  cancel_until date,
  notes text check (notes is null or length(notes) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (runner_id, race_key),
  check (check_in is null or check_out is null or check_out >= check_in)
);
alter table public.runner_race_plan enable row level security;
drop policy if exists admin_all on public.runner_race_plan;
create policy admin_all on public.runner_race_plan for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.runner_race_plan from anon, public;
grant select, insert, update, delete on public.runner_race_plan to authenticated;

-- Guardar (o quitar) el plan de una carrera. Si no queda ni prioridad, ni hotel, ni notas, la fila se borra.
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
    platform = excluded.platform, free_cancel = excluded.free_cancel, cancel_until = excluded.cancel_until, notes = excluded.notes, updated_at = now();
end $$;
grant execute on function public.runner_plan_save(text, text, text, date, int, boolean, text, date, date, date, int, numeric, text, boolean, date, text) to anon, authenticated;

-- Mis planes (todo, con prioridad y notas)
create or replace function public.runner_plans(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', race_key, 'name', race_name, 'date', race_date, 'priority', priority, 'hotel', hotel, 'hotel_name', hotel_name,
                     'booked_on', booked_on, 'check_in', check_in, 'check_out', check_out, 'rooms', rooms, 'price', price, 'platform', platform,
                     'free_cancel', free_cancel, 'cancel_until', cancel_until, 'notes', notes) order by race_date nulls last)
                   from runner_race_plan where runner_id = v_runner), '[]'::jsonb);
end $$;
grant execute on function public.runner_plans(text) to anon, authenticated;

-- Los hoteles de los compañeros en las próximas carreras (solo el hotel: sin prioridad ni notas)
create or replace function public.runner_lodging_team(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', p.race_key, 'runner_id', p.runner_id, 'name', r.name, 'hotel_name', p.hotel_name, 'check_in', p.check_in,
                     'check_out', p.check_out, 'rooms', p.rooms, 'price', p.price, 'platform', p.platform, 'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until) order by p.race_date nulls last, r.name)
                   from runner_race_plan p join runners r on r.id = p.runner_id
                   where p.hotel and p.runner_id <> v_runner and coalesce(p.race_date, current_date) >= current_date - 14), '[]'::jsonb);
end $$;
grant execute on function public.runner_lodging_team(text) to anon, authenticated;
