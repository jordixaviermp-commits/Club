-- Al publicarse la crónica de una carrera cuyos inscritos ya han puesto su puesto, la carrera debe pasar sola a «Carreras hechas».
-- No pasaba cuando la crónica la publica la tarea automática: promote_registration() exige sesión de dirección (require_admin) y la
-- tarea no la tiene, así que fallaba y el disparador se tragaba el error sin avisar. Se separa en una versión interna, sin esa
-- comprobación (nadie puede llamarla desde fuera), que usa el disparador; la pública sigue exigiendo ser dirección.

create or replace function public.promote_registration_internal(p_id uuid, p_actor text default 'Dirección')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_race uuid;
begin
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
revoke all on function public.promote_registration_internal(uuid, text) from public, anon, authenticated;

create or replace function public.promote_registration(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  return public.promote_registration_internal(p_id, 'Dirección');
end $$;

create or replace function public.trg_chronicle_published() returns trigger language plpgsql security definer set search_path = public as $$
declare g registrations;
begin
  if new.status = 'publicada' and old.status is distinct from 'publicada' then
    select * into g from registrations
     where not suspended and to_char(date, 'YYYY-MM-DD') || '|' || public.cron_name_key(name) = new.race_key limit 1;
    if found and coalesce(g.end_date, g.date) < current_date
       and exists (select 1 from registration_entries e where e.registration_id = g.id)
       and not exists (select 1 from registration_entries e where e.registration_id = g.id and e.self_position is null and not e.self_dnf) then
      begin perform public.promote_registration_internal(g.id, 'Sistema');
      exception when others then raise warning 'no se pudo pasar a resultados %: %', g.name, sqlerrm;   -- que quede en el registro de la base, no en silencio
      end;
    end if;
  end if;
  return null;
end $$;
revoke all on function public.trg_chronicle_published() from public, anon, authenticated;
