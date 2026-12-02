-- Si quien creó una carrera se borra de ella y ya no queda nadie apuntado, la carrera se borra entera
-- (antes quedaba vacía en la lista de la dirección, como una carrera normal, sin saber si se había borrado).
-- Queda anotado en Movimientos: «se borró de X» y «borró la inscripción X». Las que no creó él (de la dirección o de otro) no se tocan. UN solo trozo; se puede repetir.
create or replace function public.runner_leave(p_code text, p_registration uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_who text; v_creator uuid;
begin
  select id, name into v_runner, v_who from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  -- una ya pasada solo si aún no ha puesto su resultado
  if not exists (select 1 from registrations g where g.id = p_registration and g.date >= make_date(extract(year from current_date)::int - 1, 1, 1)
                   and (g.date >= current_date or not exists (select 1 from registration_entries e where e.registration_id = g.id
                                                                and e.runner_id = v_runner and (e.self_position is not null or e.self_dnf)))) then
    raise exception 'inscripcion_cerrada';
  end if;
  delete from registration_entries where registration_id = p_registration and runner_id = v_runner;
  select created_by into v_creator from registrations where id = p_registration;
  if v_creator = v_runner and not exists (select 1 from registration_entries where registration_id = p_registration) then
    perform set_config('app.actor', v_who, true);
    delete from registrations where id = p_registration;
    perform set_config('app.actor', '', true);
  end if;
end $$;
grant execute on function public.runner_leave(text, uuid) to anon, authenticated;
