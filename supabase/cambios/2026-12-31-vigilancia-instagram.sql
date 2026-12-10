-- Vigilancia: estadísticas de Instagram completas (sin días que falten) para el resumen de fin de año.
-- Añade a health_report() la sección «instagram»: primer y último día guardados, huecos, días a medias,
-- última fila de cuenta y de audiencia. Se puede volver a ejecutar.

create or replace function public.health_report()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  hoy date := (now() at time zone 'Europe/Madrid')::date;
  out jsonb := '{}'::jsonb; ai jsonb; req record; resp record; cron jsonb := null;
begin
  if not public.health_token_ok() then raise exception 'token_no_valido'; end if;
  out := out || jsonb_build_object('hoy', hoy, 'ahora', now());

  -- 1. Crónicas: la IA falló, se quedó colgada, o están aprobadas y no salen en Instagram
  out := out || jsonb_build_object('cronicas_ia_error', coalesce((select jsonb_agg(jsonb_build_object('carrera', race_name, 'fecha', race_date, 'motivo', coalesce(ai_error, 'sin motivo'), 'intentos', ai_tries)) from chronicle_posts where ai_state = 'error' and status <> 'publicada'), '[]'));
  out := out || jsonb_build_object('cronicas_ia_colgadas', coalesce((select jsonb_agg(jsonb_build_object('carrera', race_name, 'desde', ai_at)) from chronicle_posts where ai_state = 'pendiente' and ai_at < now() - interval '40 minutes'), '[]'));
  out := out || jsonb_build_object('cronicas_aprobadas_sin_publicar', coalesce((select jsonb_agg(jsonb_build_object('carrera', race_name, 'aprobada', updated_at, 'horas', round(extract(epoch from now() - updated_at) / 3600))) from chronicle_posts where status = 'lista' and updated_at < now() - interval '4 hours'), '[]'));
  out := out || jsonb_build_object('cronicas_sin_revisar_7_dias', coalesce((select jsonb_agg(jsonb_build_object('carrera', race_name, 'enviada', created_at)) from chronicle_posts where status = 'enviada' and created_at < now() - interval '7 days'), '[]'));

  -- 2. Estadísticas de Instagram: la captura de las 23:37 tiene que haber guardado algo en las últimas 30 h
  out := out || jsonb_build_object('instagram_ultima_captura', (select max(captured_at) from ig_snapshots where kind in ('day', 'account')));
  -- 2b. Estadísticas completas para el resumen de fin de año: un día por fila «day», sin huecos ni días a medias.
  --      La captura diaria repasa los últimos 4 días: un hueco más antiguo ya no se rellena solo (instagram_captura.py --days N).
  out := out || jsonb_build_object('instagram', (
    with d as (select key::date k, data from ig_snapshots where kind = 'day' and key ~ '^\d{4}-\d{2}-\d{2}$')
    select jsonb_build_object(
      'primer_dia', (select min(k) from d),
      'ultimo_dia', (select max(k) from d),
      'huecos', coalesce((select jsonb_agg(g::date order by g) from generate_series((select min(k) from d), hoy - 1, interval '1 day') g
                          where not exists (select 1 from d where d.k = g::date)), '[]'),
      'dias_incompletos', coalesce((select jsonb_agg(k order by k) from d where k >= hoy - 30 and k < hoy - 1 and not (data ? 'views' and data ? 'reach')), '[]'),
      'ultima_cuenta', (select max(key) from ig_snapshots where kind = 'account'),
      'ultima_audiencia', (select max(key) from ig_snapshots where kind = 'audience'))));

  -- 3. Historias: carreras de mañana con inscritos (toca historia «previa» hoy a las 10:17)
  out := out || jsonb_build_object('carreras_manana_con_inscritos', coalesce((select jsonb_agg(jsonb_build_object('carrera', g.name, 'fecha', g.date, 'inscritos', n)) from (
      select r.name, r.date, count(e.runner_id) n from registrations r join registration_entries e on e.registration_id = r.id where r.date = hoy + 1 group by r.id) g), '[]'));

  -- 4. Correcciones que piden los corredores y siguen sin respuesta
  out := out || jsonb_build_object('correcciones_pendientes', coalesce((select jsonb_agg(jsonb_build_object('corredor', ru.name, 'carrera', c.race_name, 'fecha', c.race_date, 'pide_puesto', c.new_position, 'dias', (hoy - c.created_at::date))) from correction_requests c join runners ru on ru.id = c.runner_id where c.status = 'pendiente'), '[]'));

  -- 5. Resultados sospechosos (errores al apuntar una carrera)
  out := out || jsonb_build_object('resultados_sospechosos', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('corredor', r.runner_name, 'carrera', c.name, 'fecha', c.date, 'puesto_propio', r.self_reported,
        'problema', case
          when r.dnf and (r.position is not null or r.time_seconds is not null) then 'marcado como abandono pero con puesto o tiempo'
          when r.general_position is not null and r.position is not null and r.general_position < r.position then 'puesto en la general (' || r.general_position || ') mejor que en su categoría (' || r.position || ')'
          when r.time_seconds < 900 then 'tiempo de ' || r.time_seconds || ' s (¿horas puestas como minutos?)'
          when r.time_seconds > 43200 and c.stage_info is null then 'tiempo de más de 12 h en carrera de un día'
          when r.position > 500 then 'puesto ' || r.position || ' (¿demasiado alto?)'
          when c.date > hoy then 'resultado de una carrera con fecha futura'
          when r.category is null then 'sin categoría'
        end) x
      from results r join races c on c.id = r.race_id
      where (r.dnf and (r.position is not null or r.time_seconds is not null))
         or (r.general_position is not null and r.position is not null and r.general_position < r.position)
         or r.time_seconds < 900 or (r.time_seconds > 43200 and c.stage_info is null)
         or r.position > 500 or c.date > hoy or r.category is null
      union all
      select jsonb_build_object('corredor', r1.runner_name, 'carrera', a.name || ' / ' || b.name, 'fecha', a.date, 'problema', 'dos carreras el mismo día (¿duplicada?)')
      from results r1 join races a on a.id = r1.race_id join results r2 on r2.runner_id = r1.runner_id join races b on b.id = r2.race_id
      where a.date = b.date and a.id < b.id and b.stage_info is null and a.stage_info is null
    ) s), '[]'));

  -- 6. Tareas internas de la base (pg_cron): fallos en las últimas 26 h y tareas apagadas
  begin
    execute $q$select jsonb_build_object(
        'fallos_26h', coalesce((select jsonb_agg(jsonb_build_object('tarea', j.jobname, 'cuando', d.start_time, 'error', left(d.return_message, 200))) from cron.job_run_details d join cron.job j on j.jobid = d.jobid where d.status = 'failed' and d.start_time > now() - interval '26 hours'), '[]'),
        'apagadas', coalesce((select jsonb_agg(jobname) from cron.job where not active), '[]'),
        'tareas', coalesce((select jsonb_agg(jobname) from cron.job), '[]'))$q$ into cron;
  exception when others then cron := jsonb_build_object('error', 'no se pudo leer pg_cron: ' || sqlerrm);
  end;
  out := out || jsonb_build_object('cron_base', cron);

  -- 7. Clave de Claude para las crónicas: existe y la prueba de health_ai_ping() contestó bien
  ai := jsonb_build_object('clave_guardada', exists (select 1 from vault.decrypted_secrets where name = 'anthropic_key'));
  select (value->>'id')::bigint id, (value->>'at')::timestamptz at into req from settings where key = 'health_ai_req';
  if req.id is null then ai := ai || '{"prueba":"no lanzada"}';
  else
    select * into resp from net._http_response where id = req.id;
    if resp.id is null then ai := ai || jsonb_build_object('prueba', case when req.at < now() - interval '2 minutes' then 'sin respuesta' else 'esperando' end, 'lanzada', req.at);
    elsif resp.status_code = 200 then ai := ai || jsonb_build_object('prueba', 'ok', 'lanzada', req.at);
    else
      ai := ai || jsonb_build_object('prueba', 'error', 'lanzada', req.at, 'http', resp.status_code,
        'mensaje', left(coalesce(case when resp.content ~ '^\s*\{' then resp.content::jsonb->'error'->>'message' end, resp.error_msg, resp.content, ''), 300));
    end if;
  end if;
  out := out || jsonb_build_object('claude_api', ai);
  return out;
end $$;
revoke all on function public.health_report() from public;
grant execute on function public.health_report() to anon, authenticated;

select 'vigilancia de estadísticas de Instagram lista' as resultado;
