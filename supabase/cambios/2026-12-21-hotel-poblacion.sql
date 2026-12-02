-- Población del hotel: a veces la carrera es en un sitio y el alojamiento está unos pueblos más allá.
-- UN solo trozo; se puede repetir. (Se sustituye la función de guardar por una con un parámetro más.)
alter table public.runner_race_plan add column if not exists hotel_town text check (hotel_town is null or length(hotel_town) <= 80);

drop function if exists public.runner_plan_save(text, text, text, date, int, boolean, text, date, date, date, int, numeric, text, boolean, date, text);
create or replace function public.runner_plan_save(p_code text, p_key text, p_name text, p_date date, p_priority int, p_hotel boolean, p_hotel_name text,
                                                    p_booked_on date, p_check_in date, p_check_out date, p_rooms int, p_price numeric, p_platform text,
                                                    p_free_cancel boolean, p_cancel_until date, p_notes text, p_town text default null)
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
  insert into runner_race_plan (runner_id, race_key, race_name, race_date, priority, hotel, hotel_name, booked_on, check_in, check_out, rooms, price, platform, free_cancel, cancel_until, notes, hotel_town, updated_at)
  values (v_runner, p_key, coalesce(nullif(trim(p_name), ''), 'Carrera'), p_date, p_priority::smallint, v_hotel,
          case when v_hotel then nullif(trim(p_hotel_name), '') end, case when v_hotel then p_booked_on end, case when v_hotel then p_check_in end, case when v_hotel then p_check_out end,
          case when v_hotel then p_rooms::smallint end, case when v_hotel then p_price end, case when v_hotel then nullif(trim(p_platform), '') end,
          case when v_hotel then p_free_cancel end, case when v_hotel and p_free_cancel then p_cancel_until end, nullif(trim(p_notes), ''), case when v_hotel then nullif(trim(p_town), '') end, now())
  on conflict (runner_id, race_key) do update set race_name = excluded.race_name, race_date = excluded.race_date, priority = excluded.priority, hotel = excluded.hotel,
    hotel_name = excluded.hotel_name, booked_on = excluded.booked_on, check_in = excluded.check_in, check_out = excluded.check_out, rooms = excluded.rooms, price = excluded.price,
    platform = excluded.platform, free_cancel = excluded.free_cancel, cancel_until = excluded.cancel_until, notes = excluded.notes, hotel_town = excluded.hotel_town, updated_at = now(),
    price_pp = case when excluded.hotel then runner_race_plan.price_pp end;
  if not v_hotel then delete from runner_plan_share where owner_id = v_runner and race_key = p_key; end if;
end $$;
grant execute on function public.runner_plan_save(text, text, text, date, int, boolean, text, date, date, date, int, numeric, text, boolean, date, text, text) to anon, authenticated;

create or replace function public.runner_plans(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'date') from (
      select jsonb_build_object('key', p.race_key, 'name', p.race_name, 'date', p.race_date, 'priority', p.priority, 'hotel', p.hotel, 'hotel_name', p.hotel_name, 'hotel_town', p.hotel_town,
               'booked_on', p.booked_on, 'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms, 'price', p.price, 'price_pp', p.price_pp, 'platform', p.platform,
               'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until, 'notes', p.notes,
               'shared', coalesce((select jsonb_agg(jsonb_build_object('id', s.runner_id, 'name', r.name) order by r.name) from runner_plan_share s join runners r on r.id = s.runner_id
                                    where s.owner_id = p.runner_id and s.race_key = p.race_key), '[]'::jsonb)) as x
        from runner_race_plan p where p.runner_id = v_runner
      union all
      select jsonb_build_object('key', p.race_key, 'name', p.race_name, 'date', p.race_date, 'hotel', true, 'hotel_name', p.hotel_name, 'hotel_town', p.hotel_town, 'booked_on', p.booked_on,
               'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms,
               'price', coalesce(p.price_pp, round(p.price / (1 + (select count(*) from runner_plan_share q where q.owner_id = p.runner_id and q.race_key = p.race_key)), 2)),
               'platform', p.platform, 'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until, 'shared_by', jsonb_build_object('id', p.runner_id, 'name', o.name))
        from runner_plan_share s join runner_race_plan p on p.runner_id = s.owner_id and p.race_key = s.race_key join runners o on o.id = p.runner_id
       where s.runner_id = v_runner and p.hotel
    ) t), '[]'::jsonb);
end $$;
grant execute on function public.runner_plans(text) to anon, authenticated;

create or replace function public.runner_lodging_team(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_runner uuid;
begin
  select id into v_runner from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', p.race_key, 'runner_id', p.runner_id, 'name', r.name,
                     'with', coalesce((select jsonb_agg(o.name order by o.name) from runner_plan_share s join runners o on o.id = s.runner_id where s.owner_id = p.runner_id and s.race_key = p.race_key), '[]'::jsonb),
                     'hotel_name', p.hotel_name, 'hotel_town', p.hotel_town, 'check_in', p.check_in, 'check_out', p.check_out, 'rooms', p.rooms,
                     'price', coalesce(p.price_pp, round(p.price / (1 + (select count(*) from runner_plan_share q where q.owner_id = p.runner_id and q.race_key = p.race_key)), 2)),
                     'platform', p.platform, 'free_cancel', p.free_cancel, 'cancel_until', p.cancel_until) order by p.race_date nulls last, r.name)
                   from runner_race_plan p join runners r on r.id = p.runner_id
                   where p.hotel and p.runner_id <> v_runner and coalesce(p.race_date, current_date) >= current_date - 14
                     and not exists (select 1 from runner_plan_share s where s.owner_id = p.runner_id and s.race_key = p.race_key and s.runner_id = v_runner)), '[]'::jsonb);
end $$;
grant execute on function public.runner_lodging_team(text) to anon, authenticated;
