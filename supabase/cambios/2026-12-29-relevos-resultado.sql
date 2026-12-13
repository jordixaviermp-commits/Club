-- Relevos: todo el equipo tiene el mismo resultado. Cuando un miembro del equipo (o quien lo creó) pone su puesto, tiempo o puesto en la general,
-- se copia a los demás compañeros del club del equipo que también están en la carrera, si aún no tenían resultado o tenían ese mismo puesto
-- (así se mantienen al día el tiempo y la general sin pisar un resultado distinto que ya hubieran puesto).
create or replace function public.relay_share_result(p_runner uuid, p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_key text; v_pos int; v_gen int; v_time int; v_dnf boolean; v_pod text; v_mates uuid[]; m uuid;
begin
  if p_kind = 'reg' then
    select to_char(g.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(g.name), e.self_position, e.self_general_position, e.self_time_seconds, coalesce(e.self_dnf, false), e.self_podium_type
      into v_key, v_pos, v_gen, v_time, v_dnf, v_pod
      from registrations g join registration_entries e on e.registration_id = g.id and e.runner_id = p_runner where g.id = p_id;
  elsif p_kind = 'race' then
    select to_char(g.date, 'YYYY-MM-DD') || '|' || public.cron_name_key(g.name), x.position, x.general_position, x.time_seconds, coalesce(x.dnf, false), x.podium_type
      into v_key, v_pos, v_gen, v_time, v_dnf, v_pod
      from races g join results x on x.race_id = g.id and x.runner_id = p_runner where g.id = p_id;
  else return; end if;
  if v_key is null or (v_pos is null and not v_dnf) then return; end if;
  select array_agg(distinct t.m) into v_mates from (
    select member_id as m from race_relays where race_key = v_key and runner_id = p_runner
    union select runner_id from race_relays where race_key = v_key and member_id = p_runner
    union select r2.member_id from race_relays r2 where r2.race_key = v_key and r2.runner_id in (select runner_id from race_relays where race_key = v_key and member_id = p_runner)
  ) t where t.m is not null and t.m <> p_runner;
  if v_mates is null then return; end if;
  foreach m in array v_mates loop
    begin
      perform public.assert_result_open(p_kind, p_id, m);   -- si su resultado está cerrado (publicado en redes), no se toca
      if p_kind = 'reg' then
        update registration_entries set self_position = v_pos, self_general_position = v_gen, self_time_seconds = v_time, self_dnf = v_dnf, self_podium_type = v_pod, self_reported_at = now()
         where registration_id = p_id and runner_id = m
           and ((self_position is null and not coalesce(self_dnf, false)) or (self_position is not distinct from v_pos and coalesce(self_dnf, false) = v_dnf));
      else
        update results set position = v_pos, general_position = v_gen, time_seconds = v_time, dnf = v_dnf, podium_type = coalesce(v_pod, 'suelta'), self_reported = true
         where race_id = p_id and runner_id = m
           and ((position is null and not coalesce(dnf, false)) or (position is not distinct from v_pos and coalesce(dnf, false) = v_dnf));
      end if;
    exception when others then null;
    end;
  end loop;
end $$;
revoke all on function public.relay_share_result(uuid, text, uuid) from public, anon, authenticated;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.runner_report_result(text,text,uuid,integer,text,text,integer,boolean)'::regprocedure);
  if d not like '%relay_share_result%' then
    execute regexp_replace(d, 'end \$function\$\s*$', E'  perform public.relay_share_result(v_runner, p_kind, p_id);\nend $function$');
  end if;
  d := pg_get_functiondef('public.runner_set_general(text,text,uuid,integer)'::regprocedure);
  if d not like '%relay_share_result%' then
    execute regexp_replace(d, 'end \$function\$\s*$', E'  perform public.relay_share_result(v_runner, p_kind, p_id);\nend $function$');
  end if;
end $$;
