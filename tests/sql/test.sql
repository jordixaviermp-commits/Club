-- Pruebas de permisos y funciones. Se ejecuta con tests/sql/run.sh
\set ON_ERROR_STOP 1
set client_min_messages = warning;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'jordi@example.com'),
                              ('00000000-0000-0000-0000-00000000000b', 'otro@example.com');
insert into public.admins select id from auth.users where email = 'jordi@example.com';

create function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then raise notice 'OK (falla como debe): %', label; return; end;
  raise exception 'DEBERÍA HABER FALLADO: %', label;
end $$;
create function pg_temp.check(cond boolean, label text) returns void language plpgsql as $$
begin if not cond then raise exception 'FALLO: %', label; end if; raise notice 'OK: %', label; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ===== Dirección =====
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into runners (id, name, category, code) values
  ('10000000-0000-0000-0000-000000000001', 'Pere Soler', 'M40', 'AAAAAAAAAA'),
  ('10000000-0000-0000-0000-000000000002', 'Anna Puig',  'Élite', 'BBBBBBBBBB');
select save_registration('{"name":"Volta Futura","date":"2099-06-14","province":"Girona","country":"España","modality":"BTT"}',
                         '[{"runner_id":"10000000-0000-0000-0000-000000000001","category":"M40"}]') as reg \gset
select pg_temp.check((select count(*) from registration_entries) = 1, 'inscripción con 1 inscrito');
select pg_temp.check(jsonb_array_length(admin_movements()) >= 1 and admin_movements()::text like '%se inscribió en Volta Futura%', 'movimientos: la dirección ve las inscripciones');
select save_registration(jsonb_build_object('id', :'reg', 'name','Volta Futura','date','2099-06-14','modality','BTT'), '[]');
select pg_temp.check((select count(*) from registration_entries) = 0, 'quitar inscritos al guardar lista vacía');
select save_registration(jsonb_build_object('id', :'reg', 'name','Volta Futura','date','2099-06-14','modality','BTT'),
                         '[{"runner_id":"10000000-0000-0000-0000-000000000001","category":"M40"}]');
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-000000000009', 'Pasada', '2000-01-01');
reset role;

-- ===== Anónimo (sin enlace) no ve nada =====
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_fail('select * from runners', 'anon no puede leer corredores (ni sus enlaces)');
select pg_temp.expect_fail('select * from results', 'anon no puede leer resultados');
select pg_temp.expect_fail('insert into registration_entries values (gen_random_uuid(), gen_random_uuid(), null)', 'anon no inserta');
select pg_temp.expect_fail('select save_race(''{}'',''[]'')', 'anon no guarda carreras');
select pg_temp.expect_fail('select runner_view(''XXXXXXXXXX'')', 'enlace inventado rechazado');
select pg_temp.check(ping() = 'ok', 'ping');

-- ===== Corredor con enlace =====
select pg_temp.check((runner_view('BBBBBBBBBB')->'me'->>'name') = 'Anna Puig', 'corredor se identifica');
select pg_temp.check(jsonb_array_length(runner_view('BBBBBBBBBB')->'registrations') = 2, 've las inscripciones');
select pg_temp.check(runner_view('BBBBBBBBBB')::text not like '%AAAAAAAAAA%', 'no ve los enlaces de otros');
select runner_join('BBBBBBBBBB', :'reg', 'Élite');
select pg_temp.check(jsonb_array_length(runner_view('AAAAAAAAAA')->'registrations'->1->'entries') = 2, 'se apunta');
select runner_leave('BBBBBBBBBB', :'reg');
select pg_temp.check(jsonb_array_length(runner_view('AAAAAAAAAA')->'registrations'->1->'entries') = 1, 'se desapunta sin tocar a otros');
select pg_temp.expect_fail('select runner_join(''BBBBBBBBBB'', ''20000000-0000-0000-0000-000000000009'', null)', 'no se apunta a carrera pasada');
reset role;

-- ===== Usuario logueado que no es dirección =====
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.check((select count(*) from runners) = 0, 'usuario no-dirección no ve corredores');
select pg_temp.expect_fail('select promote_registration(''' || :'reg' || ''')', 'no-dirección no pasa a resultados');
select pg_temp.expect_fail('insert into admins values (''00000000-0000-0000-0000-00000000000b'')', 'no se hace admin a sí mismo');

-- ===== Dirección: pasar a resultados, borrar corredor, copia =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select promote_registration(:'reg') as race \gset
select pg_temp.check((select count(*) from registrations where id = :'reg') = 0, 'inscripción eliminada al pasar');
select pg_temp.check((select runner_name from results where race_id = :'race') = 'Pere Soler', 'participante con nombre');
select save_race(jsonb_build_object('id', :'race', 'name','Volta Futura','date','2099-06-14','modality','BTT','province','Girona'),
  '[{"runner_id":"10000000-0000-0000-0000-000000000001","runner_name":"Pere Soler","category":"M40","position":2,"podium_type":"general"}]');
select pg_temp.check((select position from results where race_id = :'race') = 2, 'puesto guardado');
select pg_temp.expect_fail($q$select save_race('{"name":"X","date":"2026-01-01"}',
  '[{"runner_id":"10000000-0000-0000-0000-000000000001","runner_name":"P"},{"runner_id":"10000000-0000-0000-0000-000000000001","runner_name":"P"}]')$q$,
  'un solo puesto por carrera');
create temp table bk as select jsonb_build_object(
  'runners', (select jsonb_agg(to_jsonb(r)) from runners r),
  'registrations', (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from registrations r),
  'registration_entries', (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from registration_entries r),
  'races', (select jsonb_agg(to_jsonb(r)) from races r),
  'results', (select jsonb_agg(to_jsonb(r)) from results r)) as j;
select delete_runner('10000000-0000-0000-0000-000000000001', false);
select pg_temp.check((select runner_name from results where race_id = :'race') = 'Pere Soler', 'borrar corredor conserva historial');
select import_backup((select j from bk));
select pg_temp.check((select count(*) from runners) = 2, 'restaurar copia');
select delete_runner('10000000-0000-0000-0000-000000000001', true);
select pg_temp.check((select runner_name from results where race_id = :'race') = 'Corredor eliminado', 'borrar y anonimizar');
-- carreras de varios días
select save_race('{"name":"Volta etapas","date":"2027-06-12","end_date":"2027-06-14"}', '[]') as multi \gset
select pg_temp.check((select end_date from races where id = :'multi') = '2027-06-14', 'carrera por etapas guarda último día');
select save_race(jsonb_build_object('id', :'multi', 'name','Volta etapas','date','2027-06-12','end_date','2027-06-12'), '[]');
select pg_temp.check((select end_date from races where id = :'multi') is null, 'último día igual al primero = un solo día');
select pg_temp.expect_fail($q$select save_race('{"name":"Mal","date":"2027-06-12","end_date":"2027-06-10"}', '[]')$q$, 'fin anterior al inicio rechazado');
select save_registration('{"name":"Reg etapas","date":"2099-07-01","end_date":"2099-07-03"}', '[]') as reg2 \gset
select promote_registration(:'reg2') as race2 \gset
select pg_temp.check((select end_date from races where id = :'race2') = '2099-07-03', 'pasar a resultados conserva último día');
-- etapas dentro de una misma carrera
select save_race(jsonb_build_object('id', :'multi', 'name','Volta etapas','date','2027-06-12','end_date','2027-06-14',
  'stages', '["Prólogo","Etapa 1","Etapa 2"]'::jsonb),
  '[{"runner_id":"10000000-0000-0000-0000-000000000002","runner_name":"Anna Puig","position":2,"podium_type":"general","stage_positions":[1,null,3]}]');
select pg_temp.check((select stages->>0 from races where id = :'multi') = 'Prólogo', 'nombres de etapa guardados');
select pg_temp.check((select stage_positions from results where race_id = :'multi') = '[1,null,3]'::jsonb, 'puestos por etapa guardados');
select save_race(jsonb_build_object('id', :'multi', 'name','Volta etapas','date','2027-06-12','stages','[]'::jsonb), '[]');
select pg_temp.check((select stages from races where id = :'multi') is null, 'sin etapas = null');
-- bonos
insert into settings values ('bonus', jsonb_build_object(extract(year from current_date)::int::text,
  '{"tiers":[{"races":12,"amount":150}],"minimum":12,"penalty":{"renovado":100,"nuevo":175},"nuevos":["10000000-0000-0000-0000-000000000002"]}'::jsonb));
select save_race(jsonb_build_object('name','Bono 3 días','date', current_date - 3, 'end_date', current_date - 1),
  '[{"runner_id":"10000000-0000-0000-0000-000000000002","runner_name":"Anna Puig","position":8}]');
reset role;
set role anon;
select pg_temp.check((runner_view('BBBBBBBBBB')->'bonus'->>'done')::int >= 3, 'bono: carrera de 3 días cuenta 3');
select pg_temp.check((runner_view('BBBBBBBBBB')->'bonus'->>'nuevo')::boolean, 'bono: sabe que es nuevo');
select pg_temp.check(runner_view('BBBBBBBBBB')->'bonus'->'config' ? 'nuevos' = false, 'bono: no ve la lista de nuevos');
select pg_temp.expect_fail('select * from settings', 'anon no lee ajustes');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
update runners set contract = 'renovacion_sin_licencia' where code = 'BBBBBBBBBB';
select pg_temp.expect_fail($q$update runners set contract = 'otro' where code = 'BBBBBBBBBB'$q$, 'tipo de contrato no válido rechazado');
reset role;
set role anon;
select pg_temp.check(runner_view('BBBBBBBBBB')->'bonus'->>'contract' = 'renovacion_sin_licencia', 'bono: el corredor ve su tipo de contrato');
select pg_temp.check(not (runner_view('BBBBBBBBBB')->'bonus'->>'nuevo')::boolean, 'bono: el contrato manda sobre la lista antigua');
-- corredores que crean carreras
reset role;
set role anon;
select runner_create_registration('BBBBBBBBBB', jsonb_build_object('name','  Marxa   Nova ','date', current_date + 10, 'modality','BTT'), 'Élite') as nueva \gset
reset role;
select pg_temp.check((select name from registrations where id = :'nueva') = 'Marxa Nova', 'corredor crea carrera (nombre limpio)');
select pg_temp.check((select count(*) from registration_entries where registration_id = :'nueva') = 1, 'y queda apuntado');
select pg_temp.check((select created_by from registrations where id = :'nueva') = '10000000-0000-0000-0000-000000000002', 'consta quién la creó');
set role anon;
select pg_temp.check(runner_create_registration('BBBBBBBBBB', jsonb_build_object('name','marxa nova','date', current_date + 10), null) = :'nueva', 'mismo nombre y día: no duplica');
select pg_temp.expect_fail($q$select runner_create_registration('BBBBBBBBBB', '{"name":"Muy Vieja","date":"2000-01-01"}', null)$q$, 'no crea carreras de antes del año anterior');
select pg_temp.expect_fail($q$select runner_create_registration('BBBBBBBBBB', '{"name":"ab","date":"2099-01-01"}', null)$q$, 'nombre demasiado corto');
select pg_temp.expect_fail($q$select runner_create_registration('XXXXXXXXXXXX', '{"name":"Hack","date":"2099-01-01"}', null)$q$, 'sin enlace no crea');
select pg_temp.expect_fail($q$select runner_create_registration('BBBBBBBBBB', '{"name":"Rara","date":"2099-01-01","modality":"Patinete"}', null)$q$, 'modalidad inválida');
do $$ begin for i in 1..9 loop perform runner_create_registration('BBBBBBBBBB', jsonb_build_object('name','Spam '||i,'date', current_date + 5), null); end loop; end $$;
select pg_temp.expect_fail($q$select runner_create_registration('BBBBBBBBBB', jsonb_build_object('name','Spam 11','date', current_date + 5), null)$q$, 'límite de 10 al día');
select pg_temp.expect_fail($q$update registrations set name = 'x'$q$, 'anon no edita inscripciones');
-- editar / borrar las suyas
reset role;
insert into runners (id, name, code) values ('10000000-0000-0000-0000-000000000003', 'Carla Test', 'CCCCCCCCCC');
set role anon;
select pg_temp.check((select bool_or((g->>'mine_created')::boolean) from jsonb_array_elements(runner_view('BBBBBBBBBB')->'registrations') g), 'sabe cuáles creó');
select runner_update_registration('BBBBBBBBBB', :'nueva', jsonb_build_object('name','Marxa Nova Editada','date', current_date + 11, 'modality','Gravel'));
select pg_temp.check(runner_view('BBBBBBBBBB')::text like '%Marxa Nova Editada%', 'edita la suya');
select runner_update_registration('CCCCCCCCCC', :'nueva', jsonb_build_object('name','Marxa Nova Editada','date', current_date + 11, 'modality','Gravel', 'place','Corregido por otro'));
select pg_temp.check(runner_view('BBBBBBBBBB')::text like '%Corregido por otro%', 'cualquier corredor puede corregir los datos de una carrera');
select pg_temp.expect_fail($q$select runner_update_registration('CCCCCCCCCC', '00000000-0000-0000-0000-0000000000ff', '{"name":"Hack","date":"2099-01-01"}')$q$, 'no edita una carrera que no existe');
select pg_temp.expect_fail($q$select runner_delete_registration('CCCCCCCCCC', '$q$ || :'nueva' || $q$')$q$, 'no borra la de otro');
select runner_join('CCCCCCCCCC', :'nueva', null);
select pg_temp.expect_fail($q$select runner_delete_registration('BBBBBBBBBB', '$q$ || :'nueva' || $q$')$q$, 'no borra si hay otros apuntados');
select runner_leave('CCCCCCCCCC', :'nueva');
reset role;
update registration_entries set self_position = 3 where registration_id = :'nueva' and runner_id = (select id from runners where code = 'BBBBBBBBBB');
set role anon;
select pg_temp.expect_fail($q$select runner_delete_registration('BBBBBBBBBB', '$q$ || :'nueva' || $q$')$q$, 'si ha puesto su resultado, ya no la borra');
reset role;
update registration_entries set self_position = null where registration_id = :'nueva';
set role anon;
select runner_delete_registration('BBBBBBBBBB', :'nueva');
select pg_temp.check(runner_view('BBBBBBBBBB')::text not like '%Marxa Nova Editada%', 'borra la suya si va solo y sin resultados');
-- resultado propio
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-000000000050', 'Ayer', current_date - 1);
insert into registration_entries (registration_id, runner_id) values ('20000000-0000-0000-0000-000000000050', '10000000-0000-0000-0000-000000000002'),
  ('20000000-0000-0000-0000-000000000050', '10000000-0000-0000-0000-000000000003');
set role anon;
select runner_report_result('BBBBBBBBBB', 'reg', '20000000-0000-0000-0000-000000000050', 2, 'Élite', 'campeonato');
select runner_report_result('BBBBBBBBBB', 'reg', '20000000-0000-0000-0000-000000000050', 3, 'Élite', 'campeonato');
select runner_report_result('BBBBBBBBBB', 'reg', '20000000-0000-0000-0000-000000000050', 2, 'Élite', 'campeonato');
select pg_temp.check((select (g->'my_result'->>'position')::int from jsonb_array_elements(runner_view('BBBBBBBBBB')->'registrations') g where g->>'id' = '20000000-0000-0000-0000-000000000050') = 2, 'puede cambiar su propio resultado');
-- puesto en la general: opcional, nunca por delante del de su categoría, y viaja con la inscripción
select runner_set_general('BBBBBBBBBB', 'reg', '20000000-0000-0000-0000-000000000050', 5);
select pg_temp.check((runner_generals('BBBBBBBBBB')->'regs'->>'20000000-0000-0000-0000-000000000050')::int = 5, 'puesto general: lo guarda y lo lee');
select pg_temp.expect_fail($q$select runner_set_general('BBBBBBBBBB', 'reg', '20000000-0000-0000-0000-000000000050', 1)$q$, 'puesto general: no puede ir por delante de su categoría');
select pg_temp.expect_fail($q$select runner_set_general('BBBBBBBBBB', 'reg', '20000000-0000-0000-0000-000000000050', 10000)$q$, 'puesto general: máximo 9999');
select pg_temp.expect_fail($q$select runner_set_general('CCCCCCCCCC', 'reg', '20000000-0000-0000-0000-000000000050', 9)$q$, 'puesto general: solo el suyo');
select pg_temp.expect_fail($q$select runner_set_general('XXXXXXXXXXXX', 'reg', '20000000-0000-0000-0000-000000000050', 9)$q$, 'puesto general: enlace falso no escribe');
select pg_temp.expect_fail($q$select runner_report_result('BBBBBBBBBB', 'reg', '20000000-0000-0000-0000-000000000009', 1, null, null)$q$, 'no pone resultado donde no está apuntado');
select pg_temp.check((select (g->'my_result'->>'position')::int from jsonb_array_elements(runner_view('BBBBBBBBBB')->'registrations') g where g->>'id' = '20000000-0000-0000-0000-000000000050') = 2, 've su resultado enviado');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select promote_registration('20000000-0000-0000-0000-000000000050') as rp \gset
select pg_temp.check((select position from results where race_id = :'rp' and runner_id = '10000000-0000-0000-0000-000000000002') = 2, 'pasar a resultados copia su puesto');
select pg_temp.check((select podium_type from results where race_id = :'rp' and runner_id = '10000000-0000-0000-0000-000000000002') = 'campeonato', 'y su tipo de podio');
select pg_temp.check((select self_reported from results where race_id = :'rp' and runner_id = '10000000-0000-0000-0000-000000000002'), 'marcado como puesto por el corredor');
select pg_temp.check((select general_position from results where race_id = :'rp' and runner_id = '10000000-0000-0000-0000-000000000002') = 5, 'pasar a resultados copia su puesto general (trigger)');
reset role;
set role anon;
select runner_report_result('CCCCCCCCCC', 'race', :'rp', 7, null, null);
select runner_report_result('CCCCCCCCCC', 'race', :'rp', 6, null, null);
select runner_report_result('CCCCCCCCCC', 'race', :'rp', 7, null, null);
select runner_set_general('CCCCCCCCCC', 'race', :'rp', 21);
select pg_temp.check(exists (select 1 from jsonb_array_elements(runner_generals('BBBBBBBBBB')->'results') x where x->>0 = :'rp' and (x->>2)::int = 21), 'puesto general: el resumen del equipo lo incluye');
select runner_set_general('CCCCCCCCCC', 'race', :'rp', null);
select pg_temp.check(not exists (select 1 from jsonb_array_elements(runner_generals('BBBBBBBBBB')->'results') x where x->>0 = :'rp' and (x->>2)::int = 21), 'puesto general: se puede quitar');
select pg_temp.expect_fail($q$select runner_set_general('CCCCCCCCCC', 'race', '$q$ || :'rp' || $q$', 1)$q$, 'puesto general en carrera hecha: no por delante de su categoría');
select pg_temp.expect_fail($q$select runner_report_result('XXXXXXXXXXXX', 'race', '$q$ || :'rp' || $q$', 1, null, null)$q$, 'sin enlace no cambia puestos');
select pg_temp.check(jsonb_array_length(runner_view('BBBBBBBBBB')->'my_results') >= 1, 'mis carreras: ve sus resultados');
select pg_temp.check((runner_view('BBBBBBBBBB')->'my_results')::text not like '%Pere Soler%', 'mis carreras: solo las suyas');
select pg_temp.check(jsonb_array_length(runner_team('BBBBBBBBBB')->'races') >= 1, 'resumen equipo: ve las carreras del equipo');
select pg_temp.check(runner_team('BBBBBBBBBB')::text !~ '(BBBBBBBBBB|AAAAAAAAAA|contract|renovacion|"notes")', 'resumen equipo: sin enlaces, contratos ni notas');
select pg_temp.expect_fail($q$select runner_team('XXXXXXXXXXXX')$q$, 'resumen equipo: sin enlace no');
select pg_temp.check(jsonb_typeof(runner_team_moves('BBBBBBBBBB')) = 'array', 'movimientos del equipo: devuelve una lista');
select pg_temp.check(runner_team_moves('BBBBBBBBBB')::text !~ '(BBBBBBBBBB|AAAAAAAAAA|contract)', 'movimientos del equipo: sin enlaces ni contratos');
select pg_temp.expect_fail($q$select runner_team_moves('XXXXXXXXXXXX')$q$, 'movimientos del equipo: sin enlace no');
-- clasificación de la racha «al día»
reset role;
insert into runners (id, name, code) values ('10000000-0000-0000-0000-0000000000a1', 'Racha Uno', 'RRRRRRRRR1'), ('10000000-0000-0000-0000-0000000000a2', 'Racha Dos', 'RRRRRRRRR2');
insert into races (id, name, date) values
  ('30000000-0000-0000-0000-0000000000a1', 'Marxa Ñandú', current_date - 60), ('30000000-0000-0000-0000-0000000000a2', 'Cursa Dos', current_date - 40),
  ('30000000-0000-0000-0000-0000000000a3', 'Cursa Tres', current_date - 20), ('30000000-0000-0000-0000-0000000000a4', 'Cursa Reciente', current_date - 3);
insert into results (race_id, runner_id, runner_name, position) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'Racha Uno', 5), ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000a1', 'Racha Uno', 4),
  ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-0000000000a1', 'Racha Uno', 3), ('30000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-0000000000a1', 'Racha Uno', 9),
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a2', 'Racha Dos', 8), ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000a2', 'Racha Dos', 6),
  ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-0000000000a2', 'Racha Dos', 7);
-- crónicas pasadas por alguien: la 1ª (con ñ y mayúsculas), la 2ª y la 3ª; la reciente aún no (está en plazo)
insert into chronicles (runner_id, race_key) values
  ('10000000-0000-0000-0000-0000000000a1', to_char(current_date - 60, 'YYYY-MM-DD') || '|marxa nandu'), ('10000000-0000-0000-0000-0000000000a1', to_char(current_date - 20, 'YYYY-MM-DD') || '|cursa tres'),
  ('10000000-0000-0000-0000-0000000000a2', to_char(current_date - 40, 'YYYY-MM-DD') || '|cursa dos');
set role anon;
select pg_temp.check((select (e->>'streak')::int from jsonb_array_elements(runner_streaks('RRRRRRRRR1')) e where e->>'name' = 'Racha Uno') = 3, 'racha: tres seguidas al día y la reciente (en plazo) no la rompe');
select pg_temp.check((select (e->>'streak')::int from jsonb_array_elements(runner_streaks('RRRRRRRRR1')) e where e->>'name' = 'Racha Dos') = 3, 'racha: la crónica la pasó otro y vale para todos');
select pg_temp.check(runner_streaks('RRRRRRRRR1')::text !~ '(RRRRRRRRR|code)', 'racha: sin enlaces');
select pg_temp.expect_fail($q$select runner_streaks('XXXXXXXXXXXX')$q$, 'racha: sin enlace no');
select pg_temp.expect_fail($q$select admin_movements()$q$, 'movimientos: un corredor no los lee');
reset role;
select pg_temp.check(exists (select 1 from change_log where action = 'baja' and summary like 'se borró de %'), 'movimientos: se anota cuando alguien se borra de una carrera');
set role anon;
reset role;
delete from chronicles where runner_id in ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a2');
delete from races where id::text like '30000000-0000-0000-0000-0000000000a%';
delete from runners where id in ('10000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a2');
set role anon;

-- notas personales de inscripción (con una carrera en la que Anna está inscrita)
select set_config('t.reg', (select r->>'id' from jsonb_array_elements(runner_view('BBBBBBBBBB')->'registrations') r where r->'entries' @> '[{"runner_id":"10000000-0000-0000-0000-000000000002"}]'::jsonb limit 1), false);
reset role;
insert into runners (id, name, code) values ('10000000-0000-0000-0000-000000000009', 'Eva Test', 'EEEEEEEEEE');
set role anon;
select pg_temp.check(runner_notes_list('BBBBBBBBBB') = '{}'::jsonb, 'notas: al principio vacías');
select runner_note_set('BBBBBBBBBB', current_setting('t.reg')::uuid, '  Hotel Plaza 12-13 ene  ');
select pg_temp.check(runner_notes_list('BBBBBBBBBB')->>current_setting('t.reg') = 'Hotel Plaza 12-13 ene', 'notas: se guarda y se recorta');
select pg_temp.check(runner_notes_list('EEEEEEEEEE') = '{}'::jsonb, 'notas: otro corredor no las ve');
select pg_temp.expect_fail($q$select runner_note_set('EEEEEEEEEE', current_setting('t.reg')::uuid, 'x')$q$, 'notas: solo en carreras en las que estás inscrito');
select pg_temp.expect_fail($q$select runner_note_set('BBBBBBBBBB', current_setting('t.reg')::uuid, repeat('x', 1001))$q$, 'notas: máximo 1000 letras');
select pg_temp.expect_fail($q$select runner_notes_list('XXXXXXXXXXXX')$q$, 'notas: sin enlace no');
select runner_note_set('BBBBBBBBBB', current_setting('t.reg')::uuid, '');
select pg_temp.check(runner_notes_list('BBBBBBBBBB') = '{}'::jsonb, 'notas: vacío = borrar');
select runner_note_set('BBBBBBBBBB', current_setting('t.reg')::uuid, 'otra');
reset role;
delete from registration_entries where registration_id = current_setting('t.reg')::uuid and runner_id = '10000000-0000-0000-0000-000000000002';
select pg_temp.check((select count(*) from runner_entry_notes) = 0, 'notas: si te borras de la carrera, la nota desaparece');
insert into registration_entries (registration_id, runner_id) values (current_setting('t.reg')::uuid, '10000000-0000-0000-0000-000000000002');
set role anon;

-- carreras olvidadas (ya pasadas)
reset role;
insert into runners (id, name, code) values ('10000000-0000-0000-0000-000000000004', 'Dani Test', 'DDDDDDDDDD');
set role anon;
select runner_create_registration('DDDDDDDDDD', jsonb_build_object('name','Olvidada','date', current_date - 3), 'M40') as olv \gset
select pg_temp.check((select count(*) from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g
                       where g->>'id' = :'olv' and g->'entries' @> '[{"name":"Dani Test"}]') = 1, 'olvidada: crea una carrera pasada y queda apuntado');
select runner_report_result('DDDDDDDDDD', 'reg', :'olv', 5, null, null);
select pg_temp.check((select (g->'my_result'->>'position')::int from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g where g->>'id' = :'olv') = 5, 'olvidada: pone su resultado');
select pg_temp.expect_fail($q$select runner_leave('DDDDDDDDDD', '$q$ || :'olv' || $q$')$q$, 'olvidada: con resultado puesto ya no se borra');
select runner_join('CCCCCCCCCC', :'olv', null);
select runner_leave('CCCCCCCCCC', :'olv');
select pg_temp.check((select jsonb_array_length(g->'entries') from jsonb_array_elements(runner_view('CCCCCCCCCC')->'registrations') g where g->>'id' = :'olv') = 1, 'olvidada: otro se apunta y se borra (sin resultado)');
select pg_temp.check(runner_create_registration('DDDDDDDDDD', jsonb_build_object('name','ayer','date', current_date - 1), null) = :'rp', 'ya en resultados: se le añade a esa carrera');
select pg_temp.check((select count(*) from jsonb_array_elements(runner_view('DDDDDDDDDD')->'my_results') x where x->>'race_id' = :'rp' and x->'position' = 'null') = 1, 'ya en resultados: aparece sin puesto');
select runner_report_result('DDDDDDDDDD', 'race', :'rp', 9, null, null);
select runner_join_race('DDDDDDDDDD', :'rp', null);
select pg_temp.check((select (x->>'position')::int from jsonb_array_elements(runner_view('DDDDDDDDDD')->'my_results') x where x->>'race_id' = :'rp') = 9, 'añadirse otra vez no borra su puesto');
select pg_temp.expect_fail($q$select runner_join_race('XXXXXXXXXXXX', '$q$ || :'rp' || $q$', null)$q$, 'sin enlace no se añade');
select pg_temp.expect_fail($q$select runner_join_race('DDDDDDDDDD', gen_random_uuid(), null)$q$, 'carrera inexistente');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into races (id, name, date) values ('30000000-0000-0000-0000-000000000001', 'Futura', current_date + 5);
set role anon;
select pg_temp.expect_fail($q$select runner_join_race('DDDDDDDDDD', '30000000-0000-0000-0000-000000000001', null)$q$, 'no se añade a resultados de una carrera futura');
-- tipo de carrera y podios de circuito
select runner_create_registration('DDDDDDDDDD', jsonb_build_object('name','Copa Prueba 1','date', current_date + 20), null) as cop \gset
select runner_set_race_type('DDDDDDDDDD', :'cop', 'circuito', ' Copa Aragón XCM ');
select pg_temp.check((select g->>'circuit' from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g where g->>'id' = :'cop') = 'Copa Aragón XCM', 'tipo: el corredor marca su carrera como puntuable de un circuito');
select runner_set_race_type('CCCCCCCCCC', :'cop', 'circuito', ' Copa Aragón XCM ');
select pg_temp.expect_fail($q$select runner_set_race_type('DDDDDDDDDD', '$q$ || :'cop' || $q$', 'inventado', null)$q$, 'tipo: valor inválido');
select runner_propose_circuit('DDDDDDDDDD', 'Copa Aragón XCM', extract(year from current_date)::int, 2, 'categoria') as cp \gset
select pg_temp.check((runner_view('DDDDDDDDDD')->'bonus'->>'extra')::int = 0, 'circuito: pendiente no suma');
select pg_temp.expect_fail($q$select runner_propose_circuit('DDDDDDDDDD', 'copa aragón xcm', extract(year from current_date)::int, 1, 'absoluta')$q$, 'circuito: no se repite');
select pg_temp.expect_fail($q$select runner_propose_circuit('DDDDDDDDDD', 'Otra Copa', extract(year from current_date)::int, 4, 'absoluta')$q$, 'circuito: solo podio');
select pg_temp.expect_fail($q$update circuit_podiums set status = 'confirmado'$q$, 'circuito: el corredor no se lo confirma');
select runner_propose_circuit('CCCCCCCCCC', 'Open Retirado', extract(year from current_date)::int, 3, 'absoluta') as cp2 \gset
select pg_temp.expect_fail($q$select runner_cancel_circuit('DDDDDDDDDD', '$q$ || :'cp2' || $q$')$q$, 'circuito: no retira el de otro');
select runner_cancel_circuit('CCCCCCCCCC', :'cp2');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.expect_fail($q$insert into circuit_podiums (runner_id, year, circuit, position, status)
 select runner_id, year, 'COPA ARAGON-XCM', 3, 'confirmado' from circuit_podiums$q$, 'circuito: Dirección no duplica una solicitud pendiente ni con otro formato');
update circuit_podiums set status = 'confirmado' where id = :'cp';
select pg_temp.check((select count(*) from circuit_podiums) = 1, 'circuito: la dirección lo ve y el retirado ya no está');
select promote_registration(:'cop') as copr \gset
select pg_temp.check((select circuit from races where id = :'copr') = 'Copa Aragón XCM', 'tipo: pasar a resultados conserva el circuito');
reset role;
set role anon;
select pg_temp.check((runner_view('DDDDDDDDDD')->'bonus'->>'extra')::int = 4, 'circuito: confirmado suma +4 al bono');
select pg_temp.check(jsonb_array_length(runner_view('DDDDDDDDDD')->'circuits') = 1, 'circuito: el corredor ve el suyo');
select pg_temp.check(jsonb_array_length(runner_view('CCCCCCCCCC')->'circuits') = 0, 'circuito: no ve los de otros');
select pg_temp.expect_fail($q$select runner_cancel_circuit('DDDDDDDDDD', '$q$ || :'cp' || $q$')$q$, 'circuito: confirmado ya no se retira');
select pg_temp.expect_fail($q$delete from circuit_podiums$q$, 'circuito: el corredor no lo borra directamente');
-- la dirección SÍ puede quitar un plus ya confirmado (por si se equivoca al confirmar)
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check((select count(*) from circuit_podiums where id = :'cp' and status = 'confirmado') = 1, 'circuito: el plus sigue ahí, confirmado');
delete from circuit_podiums where id = :'cp';
select pg_temp.check((select count(*) from circuit_podiums where id = :'cp') = 0, 'circuito: la dirección sí puede borrar un plus confirmado');
-- una inscripción ya disputada cuenta en cuanto el corredor pone su puesto (sin pasarla a resultados)
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into registrations (id, name, date, end_date) values ('20000000-0000-0000-0000-000000000060', 'Etapas Pasadas', current_date - 5, current_date - 3);
insert into registration_entries (registration_id, runner_id) values ('20000000-0000-0000-0000-000000000060', '10000000-0000-0000-0000-000000000004');
set role anon;
select pg_temp.check((runner_view('DDDDDDDDDD')->'bonus'->>'planned')::int >= 3, 'cuenta: sin resultado puesto solo es prevista');
select (runner_view('DDDDDDDDDD')->'bonus'->>'done')::int as antes, (runner_view('DDDDDDDDDD')->'bonus'->>'planned')::int as plan_antes \gset
select runner_report_result('DDDDDDDDDD', 'reg', '20000000-0000-0000-0000-000000000060', 6, null, null);
select pg_temp.check((runner_view('DDDDDDDDDD')->'bonus'->>'done')::int = :antes + 3, 'cuenta: al poner su puesto suma los 3 días a lo hecho');
select pg_temp.check((runner_view('DDDDDDDDDD')->'bonus'->>'planned')::int = :plan_antes - 3, 'cuenta: y deja de ser prevista');
-- noticias de la dirección
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into announcements (title, body) values ('Quedada social', E'Cena del club\nhttps://example.com');
insert into announcements (title, body, expires_at) values ('Pedido de ropa', 'Hasta el viernes', current_date + 3);
insert into announcements (title, body, expires_at) values ('Ya pasada', 'No debe verse', current_date - 1);
select pg_temp.expect_fail($q$insert into announcements (title) values ('ab')$q$, 'noticia: título demasiado corto');
reset role;
set role anon;
select pg_temp.check(jsonb_array_length(runner_news('BBBBBBBBBB')) = 2, 'noticias: el corredor ve las vigentes y no la caducada');
select pg_temp.check(runner_news('BBBBBBBBBB')->0->>'title' = 'Pedido de ropa', 'noticias: la más reciente primero');
select pg_temp.expect_fail($q$select runner_news('XXXXXXXXXXXX')$q$, 'noticias: sin enlace no');
select pg_temp.expect_fail('select * from announcements', 'noticias: anon no lee la tabla');
select pg_temp.expect_fail($q$insert into announcements (title) values ('Hack hack')$q$, 'noticias: anon no escribe');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.expect_fail($q$insert into announcements (title) values ('No soy dirección')$q$, 'noticias: un usuario que no es dirección no escribe');
reset role;
set role anon;
-- carrera suspendida: cuenta para el mínimo, no para el bono ni para poner resultado
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into registrations (id, name, date, end_date, suspended) values ('20000000-0000-0000-0000-000000000070', 'Suspendida Test', make_date(extract(year from current_date)::int, 12, 31), make_date(extract(year from current_date)::int, 12, 31) + 1, true);   -- el último día del año: así cae siempre en el año en curso (con current_date + 15 la prueba fallaba a partir del 17 de diciembre)
insert into registration_entries (registration_id, runner_id) values ('20000000-0000-0000-0000-000000000070', '10000000-0000-0000-0000-000000000004');
set role anon;
select pg_temp.check((runner_view('DDDDDDDDDD')->'bonus'->>'suspended')::int = 2, 'suspendida: sus días se cuentan aparte');
select pg_temp.check((select (g->>'suspended')::boolean from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g where g->>'id' = '20000000-0000-0000-0000-000000000070'), 'suspendida: el corredor la ve marcada');
select pg_temp.check((runner_view('CCCCCCCCCC')->'bonus'->>'suspended')::int = 0, 'suspendida: no afecta a otros');
select pg_temp.expect_fail($q$select runner_report_result('DDDDDDDDDD', 'reg', '20000000-0000-0000-0000-000000000070', 3, null, null)$q$, 'suspendida: no se pone resultado');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.expect_fail($q$select promote_registration('20000000-0000-0000-0000-000000000070')$q$, 'suspendida: no se pasa a resultados');
reset role;
set role anon;
-- formato y km de la carrera
reset role;
set role anon;
select runner_create_registration('DDDDDDDDDD', jsonb_build_object('name','Cursa de Formato','date', current_date + 30, 'modality','BTT'), null) as fmt \gset
select runner_set_race_details('DDDDDDDDDD', :'fmt', ' XCM ', 85.46);
select pg_temp.check((select g->>'subtype' from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g where g->>'id' = :'fmt') = 'XCM', 'formato: el corredor indica el formato de su carrera');
select pg_temp.check((select (g->>'km')::numeric from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g where g->>'id' = :'fmt') = 85.5, 'formato: y los km (redondeados a 1 decimal)');
select runner_set_race_details('DDDDDDDDDD', :'fmt', '', -5);
select pg_temp.check((select g->>'km' from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g where g->>'id' = :'fmt') is null, 'formato: km inválidos se dejan vacíos');
select runner_set_race_details('DDDDDDDDDD', :'fmt', 'XCO', 42);
select runner_set_race_details('CCCCCCCCCC', :'fmt', 'XCO', 42);
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select promote_registration(:'fmt') as fmtr \gset
select pg_temp.check((select subtype from races where id = :'fmtr') = 'XCO' and (select km from races where id = :'fmtr') = 42, 'formato: pasar a resultados conserva formato y km');
select pg_temp.expect_fail($q$update races set km = 5000 where id = '$q$ || :'fmtr' || $q$'$q$, 'formato: km fuera de rango');
reset role;
set role anon;
select pg_temp.check((runner_team('DDDDDDDDDD')::text like '%"subtype": "XCO"%'), 'formato: el resumen del equipo lo lleva');
-- historial de cambios, paso automático a resultados y completar datos
reset role;
truncate change_log;
set role anon;
select set_config('request.jwt.claim.sub', '', false);   -- los corredores no llevan sesión
select runner_create_registration('DDDDDDDDDD', jsonb_build_object('name','Cursa Historial','date', current_date + 40, 'modality','Gravel'), null) as hist \gset
select runner_update_registration('DDDDDDDDDD', :'hist', jsonb_build_object('name','Cursa Historial','date', current_date + 41, 'modality','Gravel'));
reset role;
select pg_temp.check((select count(*) from change_log where actor = 'Dani Test' and action = 'insert' and summary like '%Cursa Historial%') = 1, 'historial: la carrera que crea un corredor sale con su nombre');
select pg_temp.check((select count(*) from change_log where actor = 'Dani Test' and action = 'update' and summary like '%date:%') = 1, 'historial: y el cambio de fecha, con antes y después');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
update registrations set notes = 'nota nueva' where id = :'hist';
select pg_temp.check((select count(*) from change_log where actor = 'Dirección' and summary like '%notes:%') = 1, 'historial: lo que cambia la dirección sale como «Dirección»');
update registrations set notes = 'nota nueva' where id = :'hist';
select pg_temp.check((select count(*) from change_log where actor = 'Dirección') = 1, 'historial: guardar sin cambios no apunta nada');
select pg_temp.check((select count(*) from change_log) >= 3, 'historial: la dirección lo lee');
reset role;
set role anon;
select pg_temp.expect_fail('select * from change_log', 'historial: anon no lo lee');
select pg_temp.expect_fail($q$select log_change('x','race',null,'insert','x')$q$, 'historial: nadie de fuera apunta en él');
-- paso automático
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into registrations (id, name, date, province) values
  ('20000000-0000-0000-0000-000000000080', 'Auto Uno', current_date - 9, 'Huesca'),
  ('20000000-0000-0000-0000-000000000081', 'Auto Reciente', current_date - 5, null),
  ('20000000-0000-0000-0000-000000000082', 'Auto Sin Puesto', current_date - 12, null);
insert into registration_entries (registration_id, runner_id, self_position, self_podium_type) values
  ('20000000-0000-0000-0000-000000000080', '10000000-0000-0000-0000-000000000004', 2, 'campeonato'),
  ('20000000-0000-0000-0000-000000000081', '10000000-0000-0000-0000-000000000004', 5, null);
insert into registration_entries (registration_id, runner_id) values
  ('20000000-0000-0000-0000-000000000080', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000082', '10000000-0000-0000-0000-000000000003');
update registration_entries set self_time_seconds = 3725 where registration_id = '20000000-0000-0000-0000-000000000080' and runner_id = '10000000-0000-0000-0000-000000000004';
update registration_entries set paid_amount = 25, paid_at = now() where registration_id = '20000000-0000-0000-0000-000000000080' and self_position is null;
select auto_promote_registrations();
select pg_temp.check((select count(*) from registration_entries where registration_id = '20000000-0000-0000-0000-000000000080') = 2 and
  exists (select 1 from registration_entries where registration_id = '20000000-0000-0000-0000-000000000080' and paid_amount = 25 and self_position is null)
  and not exists (select 1 from races where name = 'Auto Uno'), 'auto: con pendientes mantiene la inscripción completa y el pago');
-- El segundo confirma que no salió. A partir de aquí la inscripción sí está completa.
delete from registration_entries where registration_id = '20000000-0000-0000-0000-000000000080' and self_position is null;
truncate change_log;
set role anon;
select runner_view('DDDDDDDDDD') is not null as vio \gset
reset role;
select pg_temp.check((select count(*) from races where name = 'Auto Uno') = 1 and not exists (select 1 from registrations where name = 'Auto Uno'), 'auto: con puesto puesto y una semana pasada, pasa sola a resultados');
select pg_temp.check((select count(*) from results x join races r on r.id = x.race_id where r.name = 'Auto Uno') = 1, 'auto: solo entra quien participó');
select pg_temp.check((select x.position from results x join races r on r.id = x.race_id where r.name = 'Auto Uno') = 2 and (select x.podium_type from results x join races r on r.id = x.race_id where r.name = 'Auto Uno') = 'campeonato', 'auto: con su puesto y tipo de podio');
select pg_temp.check((select x.time_seconds from results x join races r on r.id = x.race_id where r.name = 'Auto Uno') = 3725, 'tiempo: el paso automático copia el tiempo del corredor');
select pg_temp.check(exists (select 1 from registrations where name = 'Auto Reciente'), 'auto: no antes de una semana');
select pg_temp.check(exists (select 1 from registrations where name = 'Auto Sin Puesto'), 'auto: no si nadie puso su puesto');
select pg_temp.check((select count(*) from change_log where actor = 'Sistema' and action = 'auto_resultados') = 1 and (select count(*) from change_log where summary like '%Auto Uno%' and action in ('insert','delete')) = 0, 'auto: queda una sola línea en el historial');
-- completar datos: solo lo que falta
insert into races (id, name, date, province, km) values ('30000000-0000-0000-0000-000000000090', 'Completa Esta', current_date - 20, 'Lleida', 50);
insert into results (race_id, runner_id, runner_name) values ('30000000-0000-0000-0000-000000000090', '10000000-0000-0000-0000-000000000004', 'Dani Test');
set role anon;
select runner_complete_race('DDDDDDDDDD', 'race', '30000000-0000-0000-0000-000000000090', '{"province":"Huesca","place":"Graus","km":"99","subtype":"XCM"}');
select pg_temp.check((select r->>'province' from jsonb_array_elements(runner_team('DDDDDDDDDD')->'races') r where r->>'id' = '30000000-0000-0000-0000-000000000090') = 'Lleida', 'completar: no cambia lo que ya está escrito');
select pg_temp.check((select r->>'place' from jsonb_array_elements(runner_team('DDDDDDDDDD')->'races') r where r->>'id' = '30000000-0000-0000-0000-000000000090') = 'Graus', 'completar: rellena lo que faltaba (lugar)');
select pg_temp.check((select (r->>'km')::numeric from jsonb_array_elements(runner_team('DDDDDDDDDD')->'races') r where r->>'id' = '30000000-0000-0000-0000-000000000090') = 50, 'completar: ni los km ya puestos');
select pg_temp.check((select r->>'subtype' from jsonb_array_elements(runner_team('DDDDDDDDDD')->'races') r where r->>'id' = '30000000-0000-0000-0000-000000000090') = 'XCM', 'completar: y el formato que faltaba');
select pg_temp.expect_fail($q$select runner_complete_race('CCCCCCCCCC', 'race', '30000000-0000-0000-0000-000000000090', '{"place":"x"}')$q$, 'completar: solo quien participó');
select pg_temp.expect_fail($q$select runner_complete_race('XXXXXXXXXXXX', 'race', '30000000-0000-0000-0000-000000000090', '{}')$q$, 'completar: sin enlace no');
reset role;
select pg_temp.check((select count(*) from change_log where actor = 'Dani Test' and summary like '%Completa Esta%' and summary like '%place:%') = 1, 'completar: queda en el historial con su nombre');
set role anon;
-- noticias con confirmación (quedadas)
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into announcements (id, title, body, rsvp) values ('40000000-0000-0000-0000-000000000001', 'Quedada con RSVP', 'Cena', true);
insert into announcements (id, title, body) values ('40000000-0000-0000-0000-000000000002', 'Aviso sin RSVP', 'Solo informa');
insert into announcements (id, title, body, rsvp, expires_at) values ('40000000-0000-0000-0000-000000000003', 'RSVP caducado', 'x', true, current_date - 1);
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check((select (n->>'rsvp')::boolean from jsonb_array_elements(runner_news('DDDDDDDDDD')) n where n->>'id' = '40000000-0000-0000-0000-000000000001'), 'rsvp: la noticia lo pide');
select pg_temp.check((select n->>'my_answer' from jsonb_array_elements(runner_news('DDDDDDDDDD')) n where n->>'id' = '40000000-0000-0000-0000-000000000001') is null, 'rsvp: aún sin responder');
select runner_reply_news('DDDDDDDDDD', '40000000-0000-0000-0000-000000000001', 'si', 2);
select runner_reply_news('CCCCCCCCCC', '40000000-0000-0000-0000-000000000001', 'no', 5);
select pg_temp.check((select (n->>'yes_count')::int from jsonb_array_elements(runner_news('CCCCCCCCCC')) n where n->>'id' = '40000000-0000-0000-0000-000000000001') = 3, 'rsvp: cuenta él y sus 2 acompañantes');
select pg_temp.check((select (n->>'no_count')::int from jsonb_array_elements(runner_news('DDDDDDDDDD')) n where n->>'id' = '40000000-0000-0000-0000-000000000001') = 1 and (select (n->>'my_guests')::int from jsonb_array_elements(runner_news('CCCCCCCCCC')) n where n->>'id' = '40000000-0000-0000-0000-000000000001') = 0, 'rsvp: un «no» no lleva acompañantes');
select pg_temp.check((select jsonb_array_length(n->'yes_list') = 1 and (n->'yes_list'->0->>'guests')::int = 2 and (n->'yes_list'->0->>'name') is not null from jsonb_array_elements(runner_news('CCCCCCCCCC')) n where n->>'id' = '40000000-0000-0000-0000-000000000001'), 'rsvp: se ve quién asiste (nombre y acompañantes) y no los que dijeron que no');
select runner_reply_news('DDDDDDDDDD', '40000000-0000-0000-0000-000000000001', 'no', 0);
select pg_temp.check((select (n->>'yes_count')::int from jsonb_array_elements(runner_news('DDDDDDDDDD')) n where n->>'id' = '40000000-0000-0000-0000-000000000001') = 0, 'rsvp: puede cambiar su respuesta');
select pg_temp.expect_fail($q$select runner_reply_news('DDDDDDDDDD', '40000000-0000-0000-0000-000000000002', 'si', 0)$q$, 'rsvp: una noticia que no lo pide no se responde');
select pg_temp.expect_fail($q$select runner_reply_news('DDDDDDDDDD', '40000000-0000-0000-0000-000000000003', 'si', 0)$q$, 'rsvp: ni una caducada');
select pg_temp.expect_fail($q$select runner_reply_news('DDDDDDDDDD', '40000000-0000-0000-0000-000000000001', 'quizas', 0)$q$, 'rsvp: respuesta inválida');
select pg_temp.expect_fail($q$select runner_reply_news('XXXXXXXXXXXX', '40000000-0000-0000-0000-000000000001', 'si', 0)$q$, 'rsvp: sin enlace no');
select pg_temp.expect_fail('select * from announcement_replies', 'rsvp: anon no lee las respuestas');
-- correcciones de puesto
select pg_temp.check((select count(*) from jsonb_array_elements(runner_corrections('CCCCCCCCCC'))) = 0, 'corrección: ninguna al principio');
select runner_request_correction('CCCCCCCCCC', 'race', :'rp', 6, null, null, 'Me equivoqué al teclear') as corr \gset
select pg_temp.check((select c->>'status' from jsonb_array_elements(runner_corrections('CCCCCCCCCC')) c where c->>'id' = :'corr') = 'pendiente' and (select (c->>'old_position')::int from jsonb_array_elements(runner_corrections('CCCCCCCCCC')) c) = 7, 'corrección: queda pendiente con el puesto de antes');
select pg_temp.expect_fail($q$select runner_request_correction('CCCCCCCCCC', 'race', '$q$ || :'rp' || $q$', 5, null, null, null)$q$, 'corrección: no dos pendientes de la misma carrera');
select pg_temp.expect_fail($q$select runner_request_correction('CCCCCCCCCC', 'race', '$q$ || :'rp' || $q$', 7, null, null, null)$q$, 'corrección: sin cambios no');
reset role;
select id as autouno from races where name = 'Auto Uno' \gset
set role anon;
select pg_temp.expect_fail($q$select runner_request_correction('CCCCCCCCCC', 'race', '$q$ || :'autouno' || $q$', 1, null, null, null)$q$, 'corrección: solo de una carrera donde corrió');
select pg_temp.expect_fail($q$select runner_request_correction('CCCCCCCCCC', 'race', '$q$ || :'rp' || $q$', 1000, null, null, null)$q$, 'corrección: puesto válido');
select pg_temp.expect_fail('select * from correction_requests', 'corrección: anon no lee la tabla');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.expect_fail($q$select resolve_correction('$q$ || :'corr' || $q$', true, null)$q$, 'corrección: quien no es dirección no resuelve');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select resolve_correction(:'corr', true, 'Corregido');
select pg_temp.check((select position from results where race_id = :'rp' and runner_id = '10000000-0000-0000-0000-000000000003') = 6, 'corrección: al aceptar se aplica el puesto nuevo');
select pg_temp.check((select count(*) from change_log where actor = 'Dirección' and summary like '%aceptó la corrección%') = 1, 'corrección: queda en el historial');
select pg_temp.expect_fail($q$select resolve_correction('$q$ || :'corr' || $q$', true, null)$q$, 'corrección: no se resuelve dos veces');
reset role;
-- corrección de una inscripción que ya pasó a resultados (se busca por nombre y fecha)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-000000000095', 'Corrige Despues', current_date - 9);
insert into registration_entries (registration_id, runner_id, self_position) values ('20000000-0000-0000-0000-000000000095', '10000000-0000-0000-0000-000000000004', 4);
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select runner_request_correction('DDDDDDDDDD', 'reg', '20000000-0000-0000-0000-000000000095', 3, null, 'campeonato', null) as corr2 \gset
select runner_view('DDDDDDDDDD') is not null as vio2 \gset
reset role;
select pg_temp.check(exists (select 1 from races where name = 'Corrige Despues') and not exists (select 1 from registrations where name = 'Corrige Despues'), 'corrección: la inscripción ya pasó sola a resultados');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select resolve_correction(:'corr2', true, null);
select pg_temp.check((select x.position from results x join races r on r.id = x.race_id where r.name = 'Corrige Despues') = 3 and (select x.podium_type from results x join races r on r.id = x.race_id where r.name = 'Corrige Despues') = 'campeonato', 'corrección: se aplica en la carrera aunque la inscripción ya no exista');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check((select c->>'status' from jsonb_array_elements(runner_corrections('DDDDDDDDDD')) c where c->>'id' = :'corr2') = 'aceptada', 'corrección: el corredor ve que se aceptó');
select runner_request_correction('CCCCCCCCCC', 'race', :'rp', 2, null, null, null) as corr3 \gset
select runner_cancel_correction('CCCCCCCCCC', :'corr3');
select pg_temp.expect_fail($q$select runner_cancel_correction('CCCCCCCCCC', '$q$ || :'corr' || $q$')$q$, 'corrección: una ya resuelta no se retira');
-- encargado de redes
reset role;
insert into settings (key, value) values ('social', '{"code":"SOCIALCODE12345"}') on conflict (key) do update set value = excluded.value;
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-00000000f001', 'Redes Proxima', current_date + 5);
insert into registration_entries (registration_id, runner_id) values ('20000000-0000-0000-0000-00000000f001', '10000000-0000-0000-0000-000000000004'), ('20000000-0000-0000-0000-00000000f001', '10000000-0000-0000-0000-000000000003');
update registration_entries set category = 'M40' where registration_id = '20000000-0000-0000-0000-00000000f001' and runner_id = '10000000-0000-0000-0000-000000000004';
insert into registrations (id, name, date, suspended) values ('20000000-0000-0000-0000-0000000000a2', 'Redes Suspendida', current_date + 5, true);
insert into registration_entries (registration_id, runner_id) values ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000004');
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000a3', 'Redes Sin Inscritos', current_date + 6);
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000a4', 'Redes Lejana', current_date + 90);
insert into registration_entries (registration_id, runner_id) values ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000004');
insert into races (id, name, date) values ('30000000-0000-0000-0000-0000000000b1', 'Redes Reciente', current_date - 4);
insert into results (race_id, runner_id, runner_name, position) values ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000004', 'Dani Test', 2), ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000003', 'Carla Test', 9);
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check(exists (select 1 from jsonb_array_elements(social_view('SOCIALCODE12345')->'upcoming') u where u->>'name' = 'Redes Proxima')
                  and not exists (select 1 from jsonb_array_elements(social_view('SOCIALCODE12345')->'upcoming') u where u->>'name' in ('Redes Suspendida', 'Redes Sin Inscritos', 'Redes Lejana')), 'redes: próximas con inscritos, sin suspendidas, sin inscritos ni lejanas');
select pg_temp.check((select jsonb_array_length(u->'people') from jsonb_array_elements(social_view('SOCIALCODE12345')->'upcoming') u where u->>'name' = 'Redes Proxima') = 2, 'redes: con los nombres de quién va');
select pg_temp.check((select u->'people_cat' from jsonb_array_elements(social_view('SOCIALCODE12345')->'upcoming') u where u->>'name' = 'Redes Proxima') @> '["Dani Test (M40)"]'::jsonb, 'redes: cada inscrito sale con su categoría');
select pg_temp.check((select jsonb_array_length(x->'podium') from jsonb_array_elements(social_view('SOCIALCODE12345')->'recent') x where x->>'name' = 'Redes Reciente') = 1
                 and (select x->'podium'->0->>'name' from jsonb_array_elements(social_view('SOCIALCODE12345')->'recent') x where x->>'name' = 'Redes Reciente') = 'Dani Test', 'redes: resultados recientes con su podio');
select pg_temp.check(social_view('SOCIALCODE12345')::text not like '%code%' and social_view('SOCIALCODE12345')::text not like '%contract%', 'redes: sin enlaces ni contratos');
select pg_temp.expect_fail($q$select social_view('OTROCODIGO12345')$q$, 'redes: código equivocado');
select pg_temp.expect_fail($q$select social_view('')$q$, 'redes: sin código');
select pg_temp.expect_fail($q$select social_view('AAAAAAAAAA')$q$, 'redes: el enlace de un corredor no vale');
select pg_temp.expect_fail($q$select social_check('SOCIALCODE12345')$q$, 'redes: la comprobación interna no es pública');
select social_mark('SOCIALCODE12345', '2026-11-20|redes proxima', true);
select pg_temp.check(social_view('SOCIALCODE12345')->'posted' ? '2026-11-20|redes proxima', 'redes: marca como publicada');
select social_mark('SOCIALCODE12345', '2026-11-20|redes proxima', false);
select pg_temp.check(not (social_view('SOCIALCODE12345')->'posted' ? '2026-11-20|redes proxima'), 'redes: y la desmarca');
select pg_temp.expect_fail($q$select social_mark('SOCIALCODE12345', 'a', true)$q$, 'redes: clave inválida');
select pg_temp.expect_fail($q$select social_mark('OTROCODIGO12345', '2026-11-20|redes proxima', true)$q$, 'redes: marcar sin código válido');
select pg_temp.expect_fail('select * from social_posts', 'redes: anon no lee las marcas');
select pg_temp.expect_fail('select * from settings', 'redes: ni los ajustes (donde está el código)');
-- documentos (contratos)
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select upload_document('10000000-0000-0000-0000-000000000002', 2026, 'Contrato 2026', 'contrato.pdf', 'application/pdf', encode('%PDF-1.4 hola'::bytea, 'base64')) as doc \gset
select pg_temp.check(convert_from(decode(get_document(:'doc')->>'b64', 'base64'), 'UTF8') = '%PDF-1.4 hola', 'dirección sube y descarga');
select pg_temp.expect_fail($q$select upload_document('10000000-0000-0000-0000-000000000002', 2026, 'x', 'x.exe', 'application/x-msdownload', 'aGk=')$q$, 'solo PDF o imágenes');
reset role;
set role anon;
select pg_temp.check(jsonb_array_length(runner_documents_list('BBBBBBBBBB')) = 1, 'el corredor ve su contrato');
select pg_temp.check(runner_documents_list('BBBBBBBBBB')::text not like '%hola%', 'la lista no lleva el archivo');
select pg_temp.check(convert_from(decode(runner_get_document('BBBBBBBBBB', :'doc')->>'b64', 'base64'), 'UTF8') = '%PDF-1.4 hola', 'el corredor descarga el suyo');
select pg_temp.check(jsonb_array_length(runner_documents_list('CCCCCCCCCC')) = 0, 'otro corredor no lo ve');
select pg_temp.expect_fail($q$select runner_get_document('CCCCCCCCCC', '$q$ || :'doc' || $q$')$q$, 'otro corredor no lo descarga');
select pg_temp.expect_fail('select * from runner_documents', 'anon no lee la tabla');
select pg_temp.expect_fail($q$select upload_document('10000000-0000-0000-0000-000000000002', 2026, 'x', 'x.pdf', 'application/pdf', 'aGk=')$q$, 'anon no sube');
reset role;
-- revisión médica: el corredor cuelga su certificado (lo suyo, y solo el último)
set role anon;
select runner_upload_medical('BBBBBBBBBB', extract(year from now())::int, 'cert.pdf', 'application/pdf', encode('%PDF-1.4 medica uno'::bytea, 'base64')) as med1 \gset
select pg_temp.check(jsonb_array_length(runner_documents_list('BBBBBBBBBB')) = 2, 'el certificado se suma a su contrato');
select pg_temp.check(convert_from(decode(runner_get_document('BBBBBBBBBB', :'med1')->>'b64', 'base64'), 'UTF8') = '%PDF-1.4 medica uno', 'el corredor descarga su certificado');
select runner_upload_medical('BBBBBBBBBB', extract(year from now())::int, 'cert2.pdf', 'application/pdf', encode('%PDF-1.4 medica dos'::bytea, 'base64')) as med2 \gset
select pg_temp.check(jsonb_array_length(runner_documents_list('BBBBBBBBBB')) = 2, 'un segundo certificado sustituye al primero');
select pg_temp.expect_fail($q$select runner_get_document('BBBBBBBBBB', '$q$ || :'med1' || $q$')$q$, 'el certificado anterior ya no existe');
select pg_temp.expect_fail($q$select runner_get_document('CCCCCCCCCC', '$q$ || :'med2' || $q$')$q$, 'otro corredor no ve el certificado ajeno');
select pg_temp.check(jsonb_array_length(runner_documents_list('CCCCCCCCCC')) = 0, 'ni lo ve en su lista');
select pg_temp.expect_fail($q$select runner_upload_medical('ZZZZZZZZZZ', extract(year from now())::int, 'c.pdf', 'application/pdf', 'aGk=')$q$, 'código falso no sube');
select pg_temp.expect_fail($q$select runner_upload_medical('BBBBBBBBBB', extract(year from now())::int - 2, 'c.pdf', 'application/pdf', 'aGk=')$q$, 'año fuera de rango');
select pg_temp.expect_fail($q$select runner_upload_medical('BBBBBBBBBB', extract(year from now())::int, 'c.exe', 'application/x-msdownload', 'aGk=')$q$, 'solo PDF o imágenes');
select pg_temp.expect_fail('select * from runner_documents', 'anon sigue sin leer la tabla');
reset role;
select pg_temp.check((select medical_year from runners where code = 'BBBBBBBBBB') = extract(year from now())::int, 'la subida fija el año de la revisión');
set role anon;
select runner_upload_medical('BBBBBBBBBB', extract(year from now())::int - 1, 'c.pdf', 'application/pdf', 'aGk=');
reset role;
select pg_temp.check((select medical_year from runners where code = 'BBBBBBBBBB') = extract(year from now())::int, 'un certificado más antiguo no baja el año');
select pg_temp.check((select count(*) from change_log where action = 'revision_medica_doc' and summary not like '%medica uno%') >= 1, 'queda en el historial sin contenido');
-- contrato firmado: el corredor cuelga el suyo (solo el de cada temporada) sin tocar lo que sube la dirección
set role anon;
select runner_upload_contract('BBBBBBBBBB', extract(year from now())::int + 1, 'f.pdf', 'application/pdf', encode('%PDF-1.4 firmado uno'::bytea, 'base64')) as fir1 \gset
select pg_temp.check(convert_from(decode(runner_get_document('BBBBBBBBBB', :'fir1')->>'b64', 'base64'), 'UTF8') = '%PDF-1.4 firmado uno', 'el corredor descarga su contrato firmado');
select pg_temp.check(jsonb_array_length(runner_documents_list('BBBBBBBBBB')) = 3, 'se suma al contrato de la dirección y al certificado');
select runner_upload_contract('BBBBBBBBBB', extract(year from now())::int + 1, 'f2.pdf', 'application/pdf', encode('%PDF-1.4 firmado dos'::bytea, 'base64')) as fir2 \gset
select pg_temp.check(jsonb_array_length(runner_documents_list('BBBBBBBBBB')) = 3, 'otro del mismo año sustituye al anterior');
select runner_upload_contract('BBBBBBBBBB', extract(year from now())::int, 'f3.pdf', 'application/pdf', 'aGk=');
select pg_temp.check(jsonb_array_length(runner_documents_list('BBBBBBBBBB')) = 4, 'el de otra temporada se conserva');
select pg_temp.check((select count(*) from jsonb_array_elements(runner_documents_list('BBBBBBBBBB')) x where x->>'title' = 'Contrato 2026') = 1, 'el contrato de la dirección sigue intacto');
select pg_temp.expect_fail($q$select runner_get_document('CCCCCCCCCC', '$q$ || :'fir2' || $q$')$q$, 'otro corredor no ve el firmado ajeno');
select pg_temp.expect_fail($q$select runner_upload_contract('ZZZZZZZZZZ', extract(year from now())::int, 'c.pdf', 'application/pdf', 'aGk=')$q$, 'código falso no sube el firmado');
select pg_temp.expect_fail($q$select runner_upload_contract('BBBBBBBBBB', extract(year from now())::int + 2, 'c.pdf', 'application/pdf', 'aGk=')$q$, 'año fuera de rango');
select pg_temp.expect_fail($q$select runner_upload_contract('BBBBBBBBBB', extract(year from now())::int, 'c.exe', 'application/x-msdownload', 'aGk=')$q$, 'solo PDF o imágenes (firmado)');
reset role;
-- la dirección sube el certificado y el contrato firmado de un corredor (Carla, que no tenía ninguno)
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select admin_upload_medical('10000000-0000-0000-0000-000000000003', extract(year from now())::int - 1, 'cert-carla.pdf', 'application/pdf', encode('%PDF-1.4 carla medica'::bytea, 'base64')) as cm1 \gset
select pg_temp.check((select count(*) from runner_documents where runner_id = '10000000-0000-0000-0000-000000000003' and title = 'Revisión médica') = 1, 'la dirección sube el certificado de un corredor');
select admin_upload_medical('10000000-0000-0000-0000-000000000003', extract(year from now())::int, 'cert-carla2.pdf', 'application/pdf', encode('%PDF-1.4 carla medica 2'::bytea, 'base64'));
select pg_temp.check((select count(*) from runner_documents where runner_id = '10000000-0000-0000-0000-000000000003' and title = 'Revisión médica') = 1, 'sustituye al anterior: sigue habiendo uno solo');
select pg_temp.check((select medical_year from runners where code = 'CCCCCCCCCC') = extract(year from now())::int, 'sube el año de la revisión');
select admin_upload_medical('10000000-0000-0000-0000-000000000003', extract(year from now())::int - 1, 'viejo.pdf', 'application/pdf', 'aGk=');
select pg_temp.check((select medical_year from runners where code = 'CCCCCCCCCC') = extract(year from now())::int, 'uno más antiguo no baja el año');
select admin_upload_contract('10000000-0000-0000-0000-000000000003', extract(year from now())::int + 1, 'firmado-carla.pdf', 'application/pdf', encode('%PDF-1.4 carla firmado'::bytea, 'base64'));
select admin_upload_contract('10000000-0000-0000-0000-000000000003', extract(year from now())::int + 1, 'firmado-carla2.pdf', 'application/pdf', encode('%PDF-1.4 carla firmado 2'::bytea, 'base64'));
select pg_temp.check((select count(*) from runner_documents where runner_id = '10000000-0000-0000-0000-000000000003' and title = 'Contrato firmado') = 1, 'el firmado de la dirección sustituye al de su temporada');
select pg_temp.expect_fail($q$select admin_upload_medical('10000000-0000-0000-0000-0000000000ff', extract(year from now())::int, 'x.pdf', 'application/pdf', 'aGk=')$q$, 'corredor que no existe');
select pg_temp.expect_fail($q$select admin_upload_medical('10000000-0000-0000-0000-000000000003', extract(year from now())::int, 'x.exe', 'application/x-msdownload', 'aGk=')$q$, 'la dirección también: solo PDF o imágenes');
select pg_temp.expect_fail($q$select upload_medical_internal('10000000-0000-0000-0000-000000000003', extract(year from now())::int, 'x.pdf', 'application/pdf', 'aGk=', 'x')$q$, 'la interna no se llama desde fuera');
reset role;
select pg_temp.check((select count(*) from change_log where summary = 'subió el certificado de revisión médica de Carla Test' and actor = 'Dirección') >= 1, 'queda en el historial como dirección');
set role anon;
select pg_temp.expect_fail($q$select admin_upload_medical('10000000-0000-0000-0000-000000000003', extract(year from now())::int, 'x.pdf', 'application/pdf', 'aGk=')$q$, 'anon no usa la de la dirección');
select pg_temp.expect_fail($q$select admin_upload_contract('10000000-0000-0000-0000-000000000003', extract(year from now())::int, 'x.pdf', 'application/pdf', 'aGk=')$q$, 'anon tampoco el firmado');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ee', false);
select pg_temp.expect_fail($q$select admin_upload_medical('10000000-0000-0000-0000-000000000003', extract(year from now())::int, 'x.pdf', 'application/pdf', 'aGk=')$q$, 'un usuario que no es dirección no la usa');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);   -- como estaba: los bloques siguientes cuentan con ella
-- tiempo de carrera
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-000000000090', 'Con Tiempo', current_date - 1);
insert into registration_entries (registration_id, runner_id) values
  ('20000000-0000-0000-0000-000000000090', '10000000-0000-0000-0000-000000000004'),
  ('20000000-0000-0000-0000-000000000090', '10000000-0000-0000-0000-000000000003');
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_fail($q$select runner_report_result('DDDDDDDDDD', 'reg', '20000000-0000-0000-0000-000000000090', 4, null, null, 0)$q$, 'tiempo: cero rechazado');
select pg_temp.expect_fail($q$select runner_report_result('DDDDDDDDDD', 'reg', '20000000-0000-0000-0000-000000000090', 4, null, null, 4000000)$q$, 'tiempo: absurdo rechazado');
select runner_report_result('DDDDDDDDDD', 'reg', '20000000-0000-0000-0000-000000000090', 4, null, null, 7200);
select pg_temp.check((select (g->'my_result'->>'time_seconds')::int from jsonb_array_elements(runner_view('DDDDDDDDDD')->'registrations') g where g->>'id' = '20000000-0000-0000-0000-000000000090') = 7200, 'tiempo: el corredor ve el suyo');
select pg_temp.check(runner_view('CCCCCCCCCC') is not null, 'tiempo: el tiempo es opcional (otros siguen sin él)');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select promote_registration('20000000-0000-0000-0000-000000000090') as rt \gset
reset role;
select pg_temp.check((select time_seconds from results where race_id = :'rt' and position = 4) = 7200, 'tiempo: al pasar a resultados se copia');
set role anon;
select pg_temp.check((select (x->>'time_seconds')::int from jsonb_array_elements(runner_team('DDDDDDDDDD')->'races') r, jsonb_array_elements(r->'results') x where r->>'id' = :'rt' and x->>'position' = '4') = 7200, 'tiempo: el equipo ve el tiempo de las carreras');
reset role;
-- contratos por tipo
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select upload_contract_template('renovacion_sin_licencia', 'Contrato sin licencia', 'c1.pdf', 'application/pdf', encode('%PDF-1.4 uno'::bytea, 'base64'));
select upload_contract_template('renovacion_sin_licencia', 'Contrato sin licencia v2', 'c2.pdf', 'application/pdf', encode('%PDF-1.4 dos'::bytea, 'base64'));
select pg_temp.check((select count(*) from contract_templates) = 1, 'tipo: subir otra vez el mismo tipo lo reemplaza');
select pg_temp.expect_fail($q$select upload_contract_template('otro', 'x', 'x.pdf', 'application/pdf', 'aGk=')$q$, 'tipo: contrato desconocido rechazado');
select pg_temp.expect_fail($q$select upload_contract_template('nuevo', 'x', 'x.exe', 'application/x-msdownload', 'aGk=')$q$, 'tipo: solo PDF o imágenes');
select pg_temp.check(convert_from(decode(get_contract_template('renovacion_sin_licencia')->>'b64', 'base64'), 'UTF8') = '%PDF-1.4 dos', 'tipo: la dirección descarga el vigente');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check(runner_contract_template('BBBBBBBBBB')->>'title' = 'Contrato sin licencia v2', 'tipo: el corredor ve el contrato de su tipo');
select pg_temp.check(convert_from(decode(runner_get_contract_template('BBBBBBBBBB')->>'b64', 'base64'), 'UTF8') = '%PDF-1.4 dos', 'tipo: y lo descarga');
select pg_temp.check(runner_contract_template('CCCCCCCCCC') is null, 'tipo: quien tiene otro tipo (o ninguno) no ve ese contrato');
select pg_temp.expect_fail($q$select runner_get_contract_template('CCCCCCCCCC')$q$, 'tipo: ni lo descarga');
select pg_temp.expect_fail($q$select runner_contract_template('XXXXXXXXXXXX')$q$, 'tipo: sin enlace válido no');
select pg_temp.expect_fail($q$select upload_contract_template('nuevo', 'x', 'x.pdf', 'application/pdf', 'aGk=')$q$, 'tipo: anon no sube');
select pg_temp.expect_fail('select * from contract_templates', 'tipo: anon no lee la tabla');
reset role;
-- estadísticas de Instagram: la tarea automática guarda con su token; nadie más
reset role;
select token as igtok from ig_secret \gset
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select set_config('request.headers', '{}', false);
select pg_temp.expect_fail($q$select ig_save('[{"kind":"day","key":"2026-11-13","data":{"views":10}}]')$q$, 'instagram: sin token no guarda');
select set_config('request.headers', '{"x-ig-token":"falso"}', false);
select pg_temp.expect_fail($q$select ig_save('[{"kind":"day","key":"2026-11-13","data":{"views":10}}]')$q$, 'instagram: token falso no guarda');
select set_config('request.headers', json_build_object('x-ig-token', :'igtok')::text, false);
select ig_save('[{"kind":"day","key":"2026-11-13","data":{"views":10,"reach":4}},{"kind":"media","key":"m1","data":{"views":50}},{"kind":"otro","key":"x","data":{}}]') as igguardadas \gset
select pg_temp.check(:igguardadas = 2, 'instagram: guarda las filas válidas y descarta tipos desconocidos');
select ig_save('[{"kind":"day","key":"2026-11-13","data":{"views":12}}]');
select pg_temp.expect_fail('select * from ig_snapshots', 'instagram: anon no lee las cifras');
select pg_temp.expect_fail('select * from ig_secret', 'instagram: anon no lee el token');
select pg_temp.expect_fail($q$select ig_save('{"kind":"day"}')$q$, 'instagram: tiene que ser una lista');
select set_config('request.headers', '{}', false);
reset role;
select pg_temp.check((select (data->>'views')::int from ig_snapshots where kind = 'day' and key = '2026-11-13') = 12
                 and (select (data->>'reach')::int from ig_snapshots where kind = 'day' and key = '2026-11-13') = 4, 'instagram: al repetir se actualiza y conserva lo que no venía');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check((select count(*) from ig_snapshots) = 2, 'instagram: la dirección lee las cifras');
select pg_temp.expect_fail('select * from ig_secret', 'instagram: ni la dirección lee el token desde la app');
reset role;
-- resúmenes por periodo de Insights (kind «period»): se guardan con la clave de captura y los ve la dirección
reset role;
select token as igtok2 from ig_secret \gset
set role anon;
select set_config('request.headers', json_build_object('x-ig-token', :'igtok2')::text, false);
select ig_save('[{"kind":"period","key":"2026-10-15_2026-11-13","data":{"views":11736,"net_follows":3}}]') as igper \gset
select pg_temp.check(:igper = 1, 'periodo: se guarda con la clave de captura');
select ig_save('[{"kind":"period","key":"2026-10-15_2026-11-13","data":{"interactions":294}}]');
select set_config('request.headers', '{}', false);
reset role;
select pg_temp.check((select (data->>'views')::int from ig_snapshots where kind='period') = 11736 and (select (data->>'interactions')::int from ig_snapshots where kind='period') = 294, 'periodo: al repetir se fusionan los campos');
select pg_temp.expect_fail($q$insert into ig_snapshots (kind, key, data) values ('rarito', 'x', '{}')$q$, 'periodo: tipo desconocido rechazado');
-- ===== El creador sigue pudiendo editar/borrar su carrera después de pasar a resultados =====
reset role;
set role anon;
select runner_create_registration('BBBBBBBBBB', jsonb_build_object('name','Cursa Creador','date', current_date - 2), 'Élite') as creada \gset
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select promote_registration(:'creada') as rcreada \gset
reset role;
select pg_temp.check((select created_by from races where id = :'rcreada') = '10000000-0000-0000-0000-000000000002', 'la carrera conserva quién la añadió');
set role anon;
select pg_temp.check((select (x->>'mine_created')::boolean from jsonb_array_elements(runner_view('BBBBBBBBBB')->'my_results') x where x->>'race_id' = :'rcreada'), 'el corredor sabe que la añadió él');
select runner_update_race('BBBBBBBBBB', :'rcreada', jsonb_build_object('name','Cursa Creador Editada','date', current_date - 3, 'modality','Gravel', 'km', '72.5', 'race_type', 'circuito', 'circuit', 'Open Test'));
reset role;
select pg_temp.check((select name = 'Cursa Creador Editada' and modality = 'Gravel' and km = 72.5 and circuit = 'Open Test' from races where id = :'rcreada'), 'edita su carrera ya en resultados');
select pg_temp.check(exists (select 1 from change_log where entity_id = :'rcreada' and actor = 'Anna Puig'), 'el historial dice quién la editó');
set role anon;
select runner_update_race('CCCCCCCCCC', :'rcreada', jsonb_build_object('name','Cursa Creador Editada','date', current_date - 3, 'modality','Gravel', 'km', '72.5', 'race_type', 'circuito', 'circuit', 'Open Test', 'place', 'Corregido por otro'));
reset role;
select pg_temp.check((select place = 'Corregido por otro' from races where id = :'rcreada'), 'cualquier corredor puede corregir una carrera en resultados');
select pg_temp.check(exists (select 1 from change_log where entity_id = :'rcreada' and actor = (select name from runners where code = 'CCCCCCCCCC')), 'el historial dice quién la corrigió');
set role anon;
select pg_temp.expect_fail($q$select runner_update_race('BBBBBBBBBB', '$q$ || :'rcreada' || $q$', jsonb_build_object('name','Futura','date', current_date + 5))$q$, 'una carrera en resultados no puede ir a fecha futura');
select pg_temp.expect_fail($q$select runner_delete_race('CCCCCCCCCC', '$q$ || :'rcreada' || $q$')$q$, 'no borra la carrera de otro');
select runner_join_race('CCCCCCCCCC', :'rcreada', null);
select pg_temp.expect_fail($q$select runner_delete_race('BBBBBBBBBB', '$q$ || :'rcreada' || $q$')$q$, 'no borra si otros tienen resultado');
reset role;
delete from results where race_id = :'rcreada' and runner_id = '10000000-0000-0000-0000-000000000003';
set role anon;
select pg_temp.expect_fail($q$select runner_delete_race('BBBBBBBBBB', '$q$ || :'rcreada' || $q$')$q$, 'una carrera con resultados (aunque sea solo el suyo) ya no la borra el corredor');
reset role;
select pg_temp.check(exists (select 1 from races where id = :'rcreada'), 'y la carrera sigue ahí');
-- crónicas de carrera: el corredor marca las suyas con su enlace; la dirección las lee; el resto, nada
reset role;
select code as crcode from runners order by name limit 1 \gset
select id as crid from runners where code = :'crcode' \gset
select code as crcode2 from runners where code <> :'crcode' limit 1 \gset
select name as crname from runners where code = :'crcode' \gset
set role anon;
select set_config('request.headers', '{}', false);
select pg_temp.check(runner_chronicles(:'crcode') = '[]'::jsonb, 'crónicas: al principio ninguna');
select runner_chronicle_set(:'crcode', '2026-11-08|vii btt', true);
select runner_chronicle_set(:'crcode', '2026-11-08|vii btt', true);
select runner_chronicle_set(:'crcode', '2026-10-25|salida', true);
select pg_temp.check(jsonb_array_length(runner_chronicles(:'crcode')) = 2, 'crónicas: marcar dos veces la misma no duplica');
select pg_temp.check(runner_chronicles(:'crcode2') = '[]'::jsonb, 'crónicas: cada corredor ve solo las suyas');
select runner_chronicle_set(:'crcode', '2026-10-25|salida', false);
select pg_temp.check(runner_chronicles(:'crcode') = '["2026-11-08|vii btt"]'::jsonb, 'crónicas: se puede desmarcar');
select runner_chronicle_set(:'crcode2', '2026-11-08|vii btt', true);
select runner_chronicle_set(:'crcode2', '2026-11-08|vii btt', false);
select pg_temp.check(runner_chronicles(:'crcode') = '[]'::jsonb and runner_chronicles(:'crcode2') = '[]'::jsonb, 'crónicas: deshacer la deja pendiente para todos');
select runner_chronicle_set(:'crcode', '2026-11-08|vii btt', true);
select pg_temp.expect_fail($q$select runner_chronicles('codigo-falso')$q$, 'crónicas: enlace falso no lee');
select pg_temp.expect_fail($q$select runner_chronicle_set('codigo-falso', 'abc|def', true)$q$, 'crónicas: enlace falso no marca');
select pg_temp.expect_fail($q$select runner_chronicle_set('$$ || :'crcode' || $$', 'x', true)$q$, 'crónicas: clave demasiado corta');
select pg_temp.check((select (e->>'mine')::boolean from jsonb_array_elements(runner_chronicles_team(:'crcode')) e where e->>'key' = '2026-11-08|vii btt') and (select not (e->>'mine')::boolean from jsonb_array_elements(runner_chronicles_team(:'crcode2')) e where e->>'key' = '2026-11-08|vii btt'), 'crónicas: la que pasó un compañero la ve como pasada (y no es suya)');
select pg_temp.check((select e->>'by' from jsonb_array_elements(runner_chronicles_team(:'crcode2')) e where e->>'key' = '2026-11-08|vii btt') = :'crname', 'crónicas: se sabe quién la pasó');
select pg_temp.expect_fail($q$select runner_chronicles_team('codigo-falso')$q$, 'crónicas: enlace falso no lee las del equipo');
select pg_temp.check((select (e->>'at') is not null from jsonb_array_elements(runner_chronicles_team(:'crcode')) e where e->>'key' = '2026-11-08|vii btt'), 'crónicas: se sabe el día en que se pasó');
select pg_temp.expect_fail('select * from chronicles', 'crónicas: anon no lee la tabla');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check((select count(*) from chronicles) = 1, 'crónicas: la dirección las lee');
reset role;

-- ===== Pago de la inscripción =====
reset role;
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-00000000f0a9', 'Prueba de pago', current_date + 30);
create function pg_temp.ent(p_code text, p_id text) returns jsonb language sql as $f$
  select e from jsonb_array_elements(runner_view(p_code)->'registrations') g, jsonb_array_elements(g->'entries') e
   where g->>'id' = '20000000-0000-0000-0000-00000000f0a9' and e->>'runner_id' = p_id $f$;
set role anon;
select set_config('request.headers', '{}', false);
select runner_join(:'crcode', '20000000-0000-0000-0000-00000000f0a9', 'Élite');
select pg_temp.check((pg_temp.ent(:'crcode2', :'crid')->>'paid')::boolean = false, 'pago: al apuntarse aún no está pagada');
select runner_set_paid(:'crcode', '20000000-0000-0000-0000-00000000f0a9', true, 25.5);
select pg_temp.check((pg_temp.ent(:'crcode2', :'crid')->>'paid')::boolean, 'pago: los compañeros ven que está pagada');
select pg_temp.check(pg_temp.ent(:'crcode2', :'crid')->'paid_amount' = 'null'::jsonb, 'pago: el importe no se ve a los compañeros');
select pg_temp.check((pg_temp.ent(:'crcode', :'crid')->>'paid_amount')::numeric = 25.5, 'pago: el importe lo ve su dueño');
select runner_set_paid(:'crcode', '20000000-0000-0000-0000-00000000f0a9', true, 10, current_date - 3);
select pg_temp.check((pg_temp.ent(:'crcode', :'crid')->>'paid_on')::date = current_date - 3, 'pago: el día del pago lo ve su dueño');
select pg_temp.check(pg_temp.ent(:'crcode', :'crid')->>'joined_on' is not null, 'pago: el día de la inscripción lo ve su dueño');
select pg_temp.check(pg_temp.ent(:'crcode2', :'crid')->'paid_on' = 'null'::jsonb and pg_temp.ent(:'crcode2', :'crid')->'joined_on' = 'null'::jsonb, 'pago: los compañeros no ven ni el día del pago ni el de inscripción');
select pg_temp.expect_fail($q$select runner_set_paid('$q$ || :'crcode' || $q$', '20000000-0000-0000-0000-00000000f0a9', true, null, '2001-01-01')$q$, 'pago: fecha absurda rechazada');
select runner_join(:'crcode', '20000000-0000-0000-0000-00000000f0a9', 'M40');
select pg_temp.check((pg_temp.ent(:'crcode2', :'crid')->>'paid')::boolean, 'pago: cambiar de categoría no borra el pago');
select runner_set_paid(:'crcode', '20000000-0000-0000-0000-00000000f0a9', false, null);
select pg_temp.check(not (pg_temp.ent(:'crcode2', :'crid')->>'paid')::boolean, 'pago: se puede desmarcar');
select pg_temp.expect_fail($q$select runner_set_paid('codigo-falso', '20000000-0000-0000-0000-00000000f0a9', true, null)$q$, 'pago: enlace falso no marca');
select pg_temp.expect_fail($q$select runner_set_paid('$q$ || :'crcode' || $q$', '20000000-0000-0000-0000-00000000f0a9', true, -5)$q$, 'pago: importe negativo rechazado');
select pg_temp.expect_fail($q$select runner_set_paid('$q$ || :'crcode2' || $q$', '20000000-0000-0000-0000-00000000f0a9', true, null)$q$, 'pago: sin estar inscrito no se puede marcar');
reset role;
-- actividad: abrir la app guarda la última vez (como mucho una vez por hora)
set role anon;
select runner_ping(:'crcode');
reset role;
select pg_temp.check((select last_seen from runners where code = :'crcode') > now() - interval '1 minute', 'actividad: abrir la app guarda la última vez');
update runners set last_seen = now() - interval '10 minutes' where code = :'crcode';
set role anon;
select runner_ping(:'crcode');
select runner_ping('codigo-falso');
reset role;
select pg_temp.check((select last_seen from runners where code = :'crcode') < now() - interval '9 minutes', 'actividad: no se reescribe dentro de la misma hora');
-- por valorar: personal de cada corredor, con validación y límite
select id as wid2 from runners where code = :'crcode2' \gset
set role anon;
-- La fecha estimada sigue siendo privada y el circuito se conserva cuando se confirma.
begin;
select runner_watch_save(:'crcode', null, jsonb_build_object('name', 'XCO Liga Futura', 'date', (current_date + 95)::text, 'modality', 'BTT',
  'circuit', 'Copa BTT', 'notes','📅 Fecha por confirmar')) as watch_id \gset
reset role;
select pg_temp.check(not exists (select 1 from registrations where name = 'XCO Liga Futura'), 'por valorar: no publicar fechas estimadas');
set role anon;
select runner_watch_save(:'crcode', :'watch_id', jsonb_build_object('name','XCO Liga Futura','date',(current_date + 95)::text,'modality','BTT','circuit','Copa BTT'));
reset role;
select pg_temp.check(exists (select 1 from registrations where name = 'XCO Liga Futura' and race_type = 'circuito' and circuit = 'Copa BTT'), 'por valorar: conserva el circuito al confirmar la fecha');
rollback;
select runner_watch_save(:'crcode', null, jsonb_build_object('name', 'Gran Fondo Monzón', 'date', (current_date + 40)::text, 'modality', 'Carretera', 'url', 'https://ejemplo.org/gf',
  'price', '28.5', 'deadline', (current_date + 20)::text, 'km', '120', 'notes', 'Subida larga')) as wid \gset
select pg_temp.check((select count(*) from jsonb_array_elements(runner_watch_list(:'crcode')) e where e->>'name' = 'Gran Fondo Monzón' and (e->>'price')::numeric = 28.5) = 1, 'por valorar: se guarda y se lista con sus datos');
select pg_temp.check(runner_watch_list(:'crcode2') = '[]'::jsonb, 'por valorar: el compañero no ve lo mío');
select pg_temp.check(not (runner_watch_list(:'crcode')->0 ? 'runner_id'), 'por valorar: no se devuelve el id del corredor');
select pg_temp.check(runner_watch_save(:'crcode', null, jsonb_build_object('name', 'gran fondo monzón', 'date', (current_date + 40)::text)) = :'wid'::uuid, 'por valorar: guardar dos veces la misma no la duplica');
select pg_temp.expect_fail($q$select runner_watch_save('$q$ || :'crcode2' || $q$', '$q$ || :'wid' || $q$', '{"name":"Robada","date":"$q$ || (current_date + 10)::text || $q$"}')$q$, 'por valorar: el compañero no puede editar la mía');
select runner_watch_delete(:'crcode2', :'wid');
select pg_temp.check(jsonb_array_length(runner_watch_list(:'crcode')) = 1, 'por valorar: el compañero no puede borrar la mía');
select runner_watch_save(:'crcode', :'wid', jsonb_build_object('name', 'Gran Fondo Monzón', 'date', (current_date + 41)::text, 'price', '30'));
select pg_temp.check((select (e->>'price')::numeric = 30 and e->>'url' is null and e->>'date' = (current_date + 41)::text from jsonb_array_elements(runner_watch_list(:'crcode')) e limit 1), 'por valorar: se corrige');
select pg_temp.expect_fail($q$select runner_watch_save('$q$ || :'crcode' || $q$', null, '{"name":"Con web mala","date":"$q$ || (current_date + 10)::text || $q$","url":"javascript:alert(1)"}')$q$, 'por valorar: solo enlaces http(s)');
select pg_temp.expect_fail($q$select runner_watch_save('$q$ || :'crcode' || $q$', null, '{"name":"Precio malo","date":"$q$ || (current_date + 10)::text || $q$","price":"-3"}')$q$, 'por valorar: precio negativo rechazado');
select pg_temp.expect_fail($q$select runner_watch_save('$q$ || :'crcode' || $q$', null, '{"name":"Plazo tarde","date":"$q$ || (current_date + 10)::text || $q$","deadline":"$q$ || (current_date + 12)::text || $q$"}')$q$, 'por valorar: el plazo no puede ser después de la carrera');
select pg_temp.expect_fail($q$select runner_watch_save('$q$ || :'crcode' || $q$', null, '{"name":"Sin fecha"}')$q$, 'por valorar: sin fecha no se guarda');
select pg_temp.expect_fail($q$select runner_watch_save('codigo-falso', null, '{"name":"Falsa","date":"$q$ || (current_date + 10)::text || $q$"}')$q$, 'por valorar: enlace falso rechazado');
select pg_temp.expect_fail($q$select * from runner_watch$q$, 'por valorar: la tabla no se lee directamente');
reset role;
insert into runner_watch (runner_id, name, date) select :'crid'::uuid, 'Relleno ' || i, current_date + 100 from generate_series(1, 59) i;
select pg_temp.check((select count(*) from runner_watch where runner_id = :'crid') = 60, 'por valorar: relleno de prueba hasta el límite');
set role anon;
select pg_temp.expect_fail($q$select runner_watch_save('$q$ || :'crcode' || $q$', null, '{"name":"Una de más","date":"$q$ || (current_date + 11)::text || $q$"}')$q$, 'por valorar: hay un límite de carreras guardadas');
reset role;
insert into runners (name, code) values ('Temporal Watch', 'codigo-temporal-0001') returning id as tmpid \gset
insert into runner_watch (runner_id, name, date) values (:'tmpid', 'De prueba', current_date + 5);
select set_config('app.skip_log', 'on', false);
delete from runners where id = :'tmpid';
select set_config('app.skip_log', 'off', false);
select pg_temp.check((select count(*) from runner_watch where runner_id = :'tmpid') = 1, 'por valorar: restaurar una copia no borra las guardadas');
insert into runners (id, name, code) values (:'tmpid', 'Temporal Watch', 'codigo-temporal-0001');
delete from runners where id = :'tmpid';
select pg_temp.check((select count(*) from runner_watch where runner_id = :'tmpid') = 0, 'por valorar: al borrar al corredor se borra lo suyo');
-- por valorar → Carreras: se crea sin inscritos ni dueño, sin duplicados, y se limpia sola
insert into runners (name, code) values ('Valorador Uno', 'codigo-valorador-uno-01'), ('Valorador Dos', 'codigo-valorador-dos-02');
select (select count(*) from change_log) as logn0 \gset
set role anon;
select runner_watch_save('codigo-valorador-uno-01', null, jsonb_build_object('name', 'Gran Fondo Monzón Prueba', 'date', (current_date + 60)::text, 'place', 'Monzón', 'province', 'Huesca',
  'modality', 'Carretera', 'subtype', 'Ciclodeportiva', 'km', '120', 'price', '30', 'notes', 'privado', 'url', 'https://ejemplo.org/x')) as w1 \gset
select pg_temp.check((select count(*) from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Gran Fondo Monzón Prueba' and g->>'place' = 'Monzón' and jsonb_array_length(g->'entries') = 0 and g->>'notes' is null and coalesce((g->>'mine_created')::boolean, false) = false) = 1,
  'por valorar→carreras: otro corredor la encuentra con sus datos, sin inscritos, sin notas y sin dueño');
reset role;
select pg_temp.check((select created_by is null and candidate and subtype = 'Ciclodeportiva' and km = 120 from registrations where name = 'Gran Fondo Monzón Prueba'), 'por valorar→carreras: sin dueño, marcada como candidata, con disciplina y km');
select pg_temp.check((select count(*) from change_log) = :'logn0', 'por valorar→carreras: no llena el historial de cambios');
set role anon;
select runner_watch_save('codigo-valorador-dos-02', null, jsonb_build_object('name', 'gran fondo monzon prueba', 'date', (current_date + 60)::text));
reset role;
select pg_temp.check((select count(*) from registrations where public.norm_name(name) = 'granfondomonzonprueba') = 1, 'por valorar→carreras: otro corredor la guarda con otra grafía y no se duplica');
set role anon;
select runner_create_registration('codigo-valorador-dos-02', jsonb_build_object('name', 'GRAN FONDO MONZON PRUEBA!', 'date', (current_date + 60)::text), 'M40') as rid \gset
reset role;
select pg_temp.check((select count(*) from registrations where public.norm_name(name) = 'granfondomonzonprueba') = 1 and (select id::text from registrations where public.norm_name(name) = 'granfondomonzonprueba') = :'rid', 'por valorar→carreras: inscribirse usa la que ya existe');
select pg_temp.check((select not candidate and created_by is null from registrations where id = :'rid'), 'por valorar→carreras: al apuntarse alguien deja de ser candidata');
set role anon;
select runner_watch_delete('codigo-valorador-uno-01', :'w1');
reset role;
select pg_temp.check((select count(*) from registrations where public.norm_name(name) = 'granfondomonzonprueba') = 1, 'por valorar→carreras: con inscritos no se borra al descartarla');
-- dos corredores valoran la misma; solo desaparece cuando ya no la valora nadie
set role anon;
select runner_watch_save('codigo-valorador-uno-01', null, jsonb_build_object('name', 'Solo Valorar Candidata', 'date', (current_date + 30)::text)) as w3 \gset
select runner_watch_save('codigo-valorador-dos-02', null, jsonb_build_object('name', 'Solo Valorar Candidata', 'date', (current_date + 30)::text)) as w4 \gset
select runner_watch_delete('codigo-valorador-uno-01', :'w3');
reset role;
select pg_temp.check((select count(*) from registrations where name = 'Solo Valorar Candidata') = 1, 'por valorar→carreras: si otro aún la valora, sigue en Carreras');
set role anon;
select runner_watch_delete('codigo-valorador-dos-02', :'w4');
reset role;
select pg_temp.check((select count(*) from registrations where name = 'Solo Valorar Candidata') = 0, 'por valorar→carreras: cuando nadie la valora, desaparece');
-- una candidata cuya fecha ya pasó sin inscritos se limpia al abrir la app
insert into registrations (name, date, candidate) values ('Candidata Vieja', current_date - 2, true);
select auto_promote_registrations();
select pg_temp.check((select count(*) from registrations where name = 'Candidata Vieja') = 0, 'por valorar→carreras: la que ya pasó sin inscritos se limpia sola');
select pg_temp.check(public.norm_name('Marxa del Montsení – 2ª Ç!') = 'marxadelmontseni2c', 'nombre normalizado sin tildes ni signos');
-- web de la carrera: la puede poner, cambiar o quitar cualquier corredor
set role anon;
select runner_create_registration('codigo-valorador-uno-01', jsonb_build_object('name', 'Carrera Con Web', 'date', (current_date + 45)::text, 'url', 'https://carrera.example/web'), 'M40') as rweb \gset
select pg_temp.check((select g->>'url' = 'https://carrera.example/web' from jsonb_array_elements(runner_view('codigo-valorador-uno-01')->'registrations') g where g->>'name' = 'Carrera Con Web'), 'web: el que la crea la ve');
select pg_temp.check((select g->>'url' = 'https://carrera.example/web' from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Carrera Con Web'), 'web: los demás la ven');
select runner_set_registration_url('codigo-valorador-dos-02', :'rweb', 'https://otra.example');
reset role;
select pg_temp.check((select url = 'https://otra.example' from registrations where id = :'rweb'), 'web: cualquier corredor puede cambiar la web');
set role anon;
select runner_set_registration_url('codigo-valorador-uno-01', :'rweb', 'https://carrera.example/nueva');
reset role;
select pg_temp.check((select url = 'https://carrera.example/nueva' from registrations where id = :'rweb'), 'web: y el otro también');
set role anon;
select pg_temp.expect_fail($q$select runner_set_registration_url('codigo-valorador-uno-01', '$q$ || :'rweb' || $q$', 'javascript:alert(1)')$q$, 'web: solo http(s)');
select pg_temp.expect_fail($q$select runner_set_registration_url('codigo-falso', '$q$ || :'rweb' || $q$', 'https://x.example')$q$, 'web: enlace falso rechazado');
select runner_set_registration_url('codigo-valorador-dos-02', :'rweb', '');
reset role;
select pg_temp.check((select url is null and url_by is null from registrations where id = :'rweb'), 'web: cualquiera puede quitarla');
set role anon;
select runner_set_registration_url('codigo-valorador-dos-02', :'rweb', 'https://dos.example');
reset role;
select pg_temp.check((select url = 'https://dos.example' from registrations where id = :'rweb'), 'web: y volver a ponerla');
set role anon;
-- guardada en «Por valorar» con web: se comparte; no pisa la que ya existe
select runner_watch_save('codigo-valorador-uno-01', null, jsonb_build_object('name', 'Carrera Con Web', 'date', (current_date + 45)::text, 'url', 'https://uno.example'));
reset role;
select pg_temp.check((select url = 'https://dos.example' from registrations where id = :'rweb'), 'web: Por valorar no pisa la web que ya había');
set role anon;
select runner_watch_save('codigo-valorador-uno-01', null, jsonb_build_object('name', 'Valorada Con Web', 'date', (current_date + 50)::text, 'url', 'https://valorada.example')) as wv \gset
select pg_temp.check((select g->>'url' = 'https://valorada.example' from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Valorada Con Web'), 'web: lo guardado en Por valorar con web se comparte con los demás');
select runner_watch_save('codigo-valorador-dos-02', null, jsonb_build_object('name', 'Sin Web Aun', 'date', (current_date + 52)::text));
select runner_watch_save('codigo-valorador-uno-01', null, jsonb_build_object('name', 'Sin Web Aun', 'date', (current_date + 52)::text, 'url', 'https://ahora.example'));
reset role;
select pg_temp.check((select url = 'https://ahora.example' from registrations where name = 'Sin Web Aun'), 'web: si otro la guarda con web y la carrera no tenía, queda para todos');
select pg_temp.expect_fail($q$update registrations set url = 'ftp://mal' where name = 'Sin Web Aun'$q$, 'web: la base de datos rechaza webs que no son http(s)');
-- al pasar a resultados la web se conserva
insert into registrations (name, date, url) values ('Con Web Pasada', current_date - 6, 'https://pasada.example') returning id as rpas \gset
insert into registration_entries (registration_id, runner_id, category, self_position) select :'rpas', id, 'M40', 3 from runners where code = 'codigo-valorador-uno-01';
select auto_promote_registrations();
select pg_temp.check((select url = 'https://pasada.example' from races where name = 'Con Web Pasada'), 'web: se conserva al pasar a resultados');
-- desnivel y precio de la inscripción (cualquier corredor completa lo que falta de una inscripción)
set role anon;
select runner_create_registration('codigo-valorador-uno-01', jsonb_build_object('name', 'Carrera Con Desnivel', 'date', (current_date + 48)::text, 'elevation', '1850', 'price', '27.5'), 'M40') as rdes \gset
select pg_temp.check((select (g->>'elevation')::int = 1850 and (g->>'price')::numeric = 27.5 from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Carrera Con Desnivel'), 'desnivel/precio: se guardan al crear y los demás los ven');
select runner_create_registration('codigo-valorador-dos-02', jsonb_build_object('name', 'Carrera Con Desnivel', 'date', (current_date + 48)::text, 'elevation', '999', 'price', '99'), 'M40');
reset role;
select pg_temp.check((select elevation = 1850 and price = 27.5 from registrations where id = :'rdes'), 'desnivel/precio: lo que aporta otro no pisa lo que ya había');
set role anon;
select runner_create_registration('codigo-valorador-uno-01', jsonb_build_object('name', 'Sin Datos Extra', 'date', (current_date + 49)::text, 'elevation', '99999', 'price', '-5'), 'M40') as rsin \gset
reset role;
select pg_temp.check((select elevation is null and price is null from registrations where id = :'rsin'), 'desnivel/precio: valores absurdos se ignoran');
set role anon;
select runner_complete_race('codigo-valorador-dos-02', 'reg', :'rsin', jsonb_build_object('elevation', '640', 'price', '0'));
reset role;
select pg_temp.check((select elevation = 640 and price = 0 from registrations where id = :'rsin'), 'desnivel/precio: un inscrito los completa si faltan (precio 0 = gratis)');
set role anon;
select runner_complete_race('codigo-valorador-uno-01', 'reg', :'rsin', jsonb_build_object('elevation', '1', 'price', '50'));
reset role;
select pg_temp.check((select elevation = 640 and price = 0 from registrations where id = :'rsin'), 'desnivel/precio: completar no cambia lo que ya está');
set role anon;
select runner_update_registration('codigo-valorador-uno-01', :'rsin', jsonb_build_object('name', 'Sin Datos Extra', 'date', (current_date + 49)::text, 'modality', 'Carretera', 'elevation', '700', 'price', '12'));
reset role;
select pg_temp.check((select elevation = 700 and price = 12 from registrations where id = :'rsin'), 'desnivel/precio: quien creó la carrera puede corregirlos');
set role anon;
select runner_watch_save('codigo-valorador-uno-01', null, jsonb_build_object('name', 'Valorada Con Desnivel', 'date', (current_date + 55)::text, 'elevation', '2100', 'price', '35')) as wvd \gset
select pg_temp.check((select (g->>'elevation')::int = 2100 and (g->>'price')::numeric = 35 from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Valorada Con Desnivel'), 'desnivel/precio: lo guardado en Por valorar se comparte');
select pg_temp.expect_fail($q$select runner_watch_save('codigo-valorador-uno-01', null, '{"name":"Desnivel absurdo","date":"$q$ || (current_date + 20)::text || $q$","elevation":"20000"}')$q$, 'desnivel/precio: desnivel absurdo rechazado en Por valorar');
reset role;
select pg_temp.expect_fail($q$update registrations set elevation = 0 where id = '$q$ || :'rsin' || $q$'$q$, 'desnivel/precio: la base de datos rechaza desniveles no válidos');
insert into registrations (name, date, elevation, price) values ('Con Datos Pasada', current_date - 6, 1500, 22) returning id as rdp \gset
insert into registration_entries (registration_id, runner_id, category, self_position) select :'rdp', id, 'M40', 5 from runners where code = 'codigo-valorador-uno-01';
select auto_promote_registrations();
select pg_temp.check((select elevation = 1500 and price = 22 from races where name = 'Con Datos Pasada'), 'desnivel/precio: se conservan al pasar a resultados');
select pg_temp.check((select (r->>'elevation')::int = 1500 and (r->>'price')::numeric = 22 from jsonb_array_elements(runner_team('codigo-valorador-dos-02')->'races') r where r->>'name' = 'Con Datos Pasada'), 'desnivel/precio: el resumen del equipo los incluye');
-- ubicación de la carrera para los desplazamientos
reset role;
insert into registrations (name, date, place, province, lat, lon, geo_key) values ('Con Ubicacion', current_date + 70, 'Pueblo Raro', 'Huesca', 42.01234, 0.55432, 'pueblo raro|huesca') returning id as rgeo \gset
set role anon;
select pg_temp.check((select (g->>'lat')::numeric = 42.01234 and (g->>'lon')::numeric = 0.55432 and g->>'geo_key' = 'pueblo raro|huesca' from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Con Ubicacion'), 'ubicación: los corredores reciben las coordenadas de la carrera');
reset role;
select pg_temp.expect_fail($q$update registrations set lat = 200 where name = 'Con Ubicacion'$q$, 'ubicación: la base de datos rechaza coordenadas imposibles');
insert into registrations (name, date, place, province, lat, lon, geo_key) values ('Ubicacion Pasada', current_date - 6, 'Pueblo Raro', 'Huesca', 42.01234, 0.55432, 'pueblo raro|huesca') returning id as rgp \gset
insert into registration_entries (registration_id, runner_id, category, self_position) select :'rgp', id, 'M40', 4 from runners where code = 'codigo-valorador-uno-01';
select auto_promote_registrations();
select pg_temp.check((select lat = 42.01234 and lon = 0.55432 and geo_key = 'pueblo raro|huesca' from races where name = 'Ubicacion Pasada'), 'ubicación: se conserva al pasar a resultados');
select pg_temp.check((select (r->>'lat')::numeric = 42.01234 from jsonb_array_elements(runner_team('codigo-valorador-dos-02')->'races') r where r->>'name' = 'Ubicacion Pasada'), 'ubicación: el resumen del equipo la incluye');

-- impacto en redes: el corredor ve las publicaciones del club y las cifras agregadas de 30 días
reset role;
delete from ig_snapshots where kind = 'period';   -- sin periodos, usa los días de los últimos 30
insert into social_posts (key, posted_by) values ('2026-11-01|impacto prueba', 'Redes'), ('res|2026-11-01|impacto prueba', 'Redes') on conflict do nothing;
insert into ig_snapshots (kind, key, data) values
  ('day', to_char(current_date - 2, 'YYYY-MM-DD'), '{"views": 100, "reach": 40, "interactions": 7, "follows": 2}'),
  ('day', to_char(current_date - 3, 'YYYY-MM-DD'), '{"views": 50, "reach": 20, "interactions": 3, "follows": 1}'),
  ('day', to_char(current_date - 90, 'YYYY-MM-DD'), '{"views": 9999, "reach": 1, "interactions": 1, "follows": 1}'),
  ('account', to_char(current_date - 1, 'YYYY-MM-DD'), '{"followers": 951}') on conflict (kind, key) do update set data = excluded.data;
set role anon;
select pg_temp.check((select count(*) filter (where r->>'kind' = 'day') >= 3 and count(*) filter (where r->>'kind' = 'period') = 0 and count(*) filter (where r->>'kind' = 'account' and (r->'data'->>'followers')::int = 951) = 1 from jsonb_array_elements(runner_social_impact('codigo-valorador-dos-02')->'ig_rows') r), 'impacto: entrega los días y el último nº de seguidores');
select pg_temp.check(runner_social_impact('codigo-valorador-dos-02')->'posted' @> '["2026-11-01|impacto prueba"]'::jsonb, 'impacto: ve lo publicado');
select pg_temp.expect_fail($q$select runner_social_impact('codigo-falso')$q$, 'impacto: enlace falso no lee');
select pg_temp.expect_fail('select * from social_posts', 'impacto: anon sigue sin leer la tabla de publicaciones');
-- con periodos (capturas de Insights) manda el último periodo, no los días
reset role;
insert into ig_snapshots (kind, key, data) values
  ('period', '2026-09-01_2026-09-30', '{"views": 1000, "interactions": 10, "viewers": 300, "net_follows": 3, "ages": {"35-44": 30}, "posts": [{"t": "x"}]}'),
  ('period', '2026-10-01_2026-10-31', '{"views": 4200, "interactions": 85, "viewers": 900, "net_follows": 12}') on conflict (kind, key) do update set data = excluded.data;
set role anon;
select pg_temp.check((select count(*) filter (where r->>'kind' = 'period') = 2 and count(*) filter (where r->>'kind' = 'day') >= 3 and count(*) filter (where r->>'kind' = 'account') = 1 and bool_and(not (r->'data' ? 'ages') and not (r->'data' ? 'posts')) from jsonb_array_elements(runner_social_impact('codigo-valorador-dos-02')->'ig_rows') r), 'impacto: entrega días y periodos (sin audiencia ni publicaciones) y los seguidores');
reset role;
delete from ig_snapshots where kind = 'period' and key in ('2026-09-01_2026-09-30', '2026-10-01_2026-10-31');
set role anon;

-- Solo Dirección cambia una suspensión para todo el equipo.
reset role;
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000a7', 'Suspendible Ajena', current_date + 4);
set role anon;
select pg_temp.expect_fail($q$select runner_set_suspended('codigo-valorador-dos-02', '20000000-0000-0000-0000-0000000000a7', true)$q$, 'suspender: un enlace de corredor no puede');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
update registrations set suspended = true where id = '20000000-0000-0000-0000-0000000000a7';
select pg_temp.check(exists (select 1 from registrations where id = '20000000-0000-0000-0000-0000000000a7' and suspended), 'suspender: dirección sí puede');
select set_config('request.jwt.claim.sub', '', false);
reset role;
set role anon;
select pg_temp.expect_fail($q$select runner_set_suspended('codigo-valorador-uno-01', '20000000-0000-0000-0000-0000000000a7', false)$q$, 'suspender: un enlace de corredor no puede reabrir');
reset role;
update registrations set suspended = false where id = '20000000-0000-0000-0000-0000000000a7';
-- turnos: el corredor ve solo su escamot; la dirección lo fija; valores raros se rechazan
reset role;
update runners set shift_group = 'E4' where code = 'codigo-valorador-dos-02';
set role anon;
select pg_temp.check(runner_my_shift('codigo-valorador-dos-02') = 'E4', 'turnos: el corredor ve su escamot');
select pg_temp.check(runner_my_shift('codigo-valorador-uno-01') is null, 'turnos: sin escamot devuelve vacío');
select pg_temp.expect_fail($q$select runner_my_shift('codigo-falso')$q$, 'turnos: enlace falso no lee');
select pg_temp.expect_fail($q$select shift_group from runners$q$, 'turnos: anon no lee la tabla de corredores');
reset role;
select pg_temp.expect_fail($q$update runners set shift_group = 'E9' where code = 'codigo-valorador-dos-02'$q$, 'turnos: escamot inválido rechazado');
update runners set shift_group = null where code = 'codigo-valorador-dos-02';
set role anon;
-- turnos: solo los habilitados por la dirección eligen su escamot (y solo el suyo)
select pg_temp.expect_fail($q$select runner_set_my_shift('codigo-valorador-dos-02', 'E2')$q$, 'turnos propios: sin habilitar no puede elegir');
select pg_temp.check((runner_shift_info('codigo-valorador-dos-02')->>'enabled')::boolean = false, 'turnos propios: por defecto no está habilitado');
reset role;
update runners set shift_enabled = true where code = 'codigo-valorador-dos-02';
set role anon;
select runner_set_my_shift('codigo-valorador-dos-02', 'E2');
select pg_temp.check(runner_my_shift('codigo-valorador-dos-02') = 'E2' and runner_shift_info('codigo-valorador-dos-02') = '{"enabled": true, "group": "E2"}'::jsonb, 'turnos propios: el habilitado elige su escamot');
select pg_temp.check(runner_my_shift('codigo-valorador-uno-01') is null, 'turnos propios: no toca el de otro corredor');
select runner_set_my_shift('codigo-valorador-dos-02', '');
select pg_temp.check(runner_my_shift('codigo-valorador-dos-02') is null, 'turnos propios: se puede quitar');
select pg_temp.expect_fail($q$select runner_set_my_shift('codigo-valorador-dos-02', 'E7')$q$, 'turnos propios: escamot inválido rechazado');
select pg_temp.expect_fail($q$select runner_set_my_shift('codigo-falso', 'E1')$q$, 'turnos propios: enlace falso no escribe');
select pg_temp.expect_fail($q$select runner_shift_info('codigo-falso')$q$, 'turnos propios: enlace falso no lee');
reset role;
update runners set shift_enabled = false where code = 'codigo-valorador-dos-02';
set role anon;
-- coche compartido: solo inscritos, plazas limitadas, un coche por carrera y limpieza al borrarse de la carrera
reset role;
insert into runners (id, name, code) values ('10000000-0000-0000-0000-0000000000c3', 'Pere Coche', 'CARPERE00001'), ('10000000-0000-0000-0000-0000000000c7', 'Anna Coche', 'CARANNA00001'), ('10000000-0000-0000-0000-0000000000c4', 'Dani Coche', 'CARDANI0001'), ('10000000-0000-0000-0000-0000000000c5', 'Eva Coche', 'CAREVA00001'), ('10000000-0000-0000-0000-0000000000c6', 'Fer Fuera', 'CARFER00001');
insert into registrations (id, name, date, modality) values ('20000000-0000-0000-0000-0000000000c1', 'Cursa del Coche', current_date + 10, 'Carretera'), ('20000000-0000-0000-0000-0000000000c2', 'Cursa Pasada', current_date - 3, 'Carretera');
insert into registration_entries (registration_id, runner_id) values
  ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c3'), ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c7'),
  ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c4'), ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c5'),
  ('20000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c3');
set role anon;
select runner_car_save('CARPERE00001', '20000000-0000-0000-0000-0000000000c1', 2, 'Monzón, plaza', '7:00', 'Sin parar');
select pg_temp.check((select (c->>'seats')::int = 2 and c->>'driver' = 'Pere Coche' and c->>'from' = 'Monzón, plaza' and c->>'depart' = '7:00' from jsonb_array_elements(runner_cars('CARDANI0001')) c where c->>'reg' = '20000000-0000-0000-0000-0000000000c1'), 'coche: lo ofrece un inscrito y lo ven los demás');
select pg_temp.expect_fail($q$select runner_car_save('CARFER00001', '20000000-0000-0000-0000-0000000000c1', 3, null, null, null)$q$, 'coche: no inscrito no puede ofrecer');
select pg_temp.expect_fail($q$select runner_car_save('CARPERE00001', '20000000-0000-0000-0000-0000000000c2', 3, null, null, null)$q$, 'coche: no en carreras ya pasadas');
select pg_temp.expect_fail($q$select runner_car_save('CARPERE00001', '20000000-0000-0000-0000-0000000000c1', 9, null, null, null)$q$, 'coche: máximo 8 plazas');
select pg_temp.expect_fail($q$select runner_car_save('XXXXXXXXXXXX', '20000000-0000-0000-0000-0000000000c1', 3, null, null, null)$q$, 'coche: enlace falso no escribe');
select runner_car_join('CARANNA00001', (select (c->>'id')::uuid from jsonb_array_elements(runner_cars('CARANNA00001')) c limit 1));
select runner_car_join('CARDANI0001', (select (c->>'id')::uuid from jsonb_array_elements(runner_cars('CARANNA00001')) c limit 1));
select pg_temp.check((select jsonb_array_length(c->'riders') = 2 from jsonb_array_elements(runner_cars('CARANNA00001')) c limit 1), 'coche: dos inscritos se apuntan');
select pg_temp.expect_fail($q$select runner_car_join('CAREVA00001', (select (c->>'id')::uuid from jsonb_array_elements(runner_cars('CARANNA00001')) c limit 1))$q$, 'coche: lleno');
select pg_temp.expect_fail($q$select runner_car_join('CARFER00001', (select (c->>'id')::uuid from jsonb_array_elements(runner_cars('CARANNA00001')) c limit 1))$q$, 'coche: no inscrito no se apunta');
select pg_temp.expect_fail($q$select runner_car_join('CARPERE00001', (select (c->>'id')::uuid from jsonb_array_elements(runner_cars('CARANNA00001')) c limit 1))$q$, 'coche: el conductor no se apunta a su coche');
select pg_temp.expect_fail($q$select runner_car_save('CARPERE00001', '20000000-0000-0000-0000-0000000000c1', 1, null, null, null)$q$, 'coche: no puede reducir las plazas por debajo de los apuntados');
select runner_car_save('CAREVA00001', '20000000-0000-0000-0000-0000000000c1', 3, 'Fraga', '7:30', null);
select runner_car_join('CARDANI0001', (select (c->>'id')::uuid from jsonb_array_elements(runner_cars('CARANNA00001')) c where c->>'driver' = 'Eva Coche'));
select pg_temp.check((select count(*) = 1 from (select r from jsonb_array_elements(runner_cars('CARANNA00001')) c, jsonb_array_elements(c->'riders') r where r->>'name' = 'Dani Coche') x), 'coche: solo en un coche por carrera (cambia de uno a otro)');
select runner_car_leave('CARDANI0001', '20000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) = 0 from jsonb_array_elements(runner_cars('CARANNA00001')) c, jsonb_array_elements(c->'riders') r where r->>'name' = 'Dani Coche'), 'coche: puede salir');
select runner_car_delete('CARPERE00001', '20000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(runner_cars('CARANNA00001'))), 'coche: quitarlo lo borra');
reset role;
select pg_temp.check(exists (select 1 from registration_entries where runner_id = '10000000-0000-0000-0000-0000000000c7' and car_cancelled), 'coche: aviso individual al perder la plaza');
select pg_temp.check((select count(*) = 0 from car_riders where runner_id = '10000000-0000-0000-0000-0000000000c7'), 'coche: sus pasajeros se quedan sin plaza');
delete from registration_entries where registration_id = '20000000-0000-0000-0000-0000000000c1' and runner_id = '10000000-0000-0000-0000-0000000000c5';
select pg_temp.check((select count(*) = 0 from car_offers), 'coche: si el conductor se borra de la carrera, su coche desaparece');
set role anon;
select pg_temp.expect_fail('select * from car_offers', 'coche: anon no lee las tablas');
-- limpieza de datos antiguos (solo dirección): borra hasta el año elegido y conserva lo posterior y las carreras que se prolongan al año siguiente
reset role;
insert into races (id, name, date, end_date, modality) values
  ('30000000-0000-0000-0000-0000000000f1', 'Purga Antigua', '2023-05-01', null, 'Carretera'), ('30000000-0000-0000-0000-0000000000f2', 'Purga Continua', '2024-12-30', '2025-01-02', 'Carretera'),
  ('30000000-0000-0000-0000-0000000000f3', 'Purga 2025', '2025-06-01', null, 'Carretera'), ('30000000-0000-0000-0000-0000000000f4', 'Purga Dic2024', '2024-12-10', null, 'Carretera');
insert into results (race_id, runner_id, runner_name, position) select id, '10000000-0000-0000-0000-0000000000c3', 'Pere Coche', 5 from races where name like 'Purga%';
insert into registrations (id, name, date, modality) values ('20000000-0000-0000-0000-0000000000f5', 'Purga Insc 2024', '2024-11-01', 'Carretera'), ('20000000-0000-0000-0000-0000000000f6', 'Purga Insc futura', '2099-03-01', 'Carretera');
insert into registration_entries (registration_id, runner_id) values ('20000000-0000-0000-0000-0000000000f5', '10000000-0000-0000-0000-0000000000c3'), ('20000000-0000-0000-0000-0000000000f6', '10000000-0000-0000-0000-0000000000c3');
insert into car_offers (registration_id, driver_id, seats) values ('20000000-0000-0000-0000-0000000000f5', '10000000-0000-0000-0000-0000000000c3', 2);
insert into runner_entry_notes (runner_id, registration_id, note) values ('10000000-0000-0000-0000-0000000000c3', '20000000-0000-0000-0000-0000000000f5', 'hotel');
insert into chronicles (runner_id, race_key) values ('10000000-0000-0000-0000-0000000000c3', '2024-12-10|purga dic2024'), ('10000000-0000-0000-0000-0000000000c3', '2025-06-01|purga 2025');
insert into social_posts (key) values ('2024-12-10|purga dic2024'), ('res|2024-12-10|purga dic2024'), ('2025-06-01|purga 2025');
insert into circuit_podiums (runner_id, year, circuit, position) values ('10000000-0000-0000-0000-0000000000c3', 2024, 'Circuito Purga', 1), ('10000000-0000-0000-0000-0000000000c3', 2025, 'Circuito Purga', 2);
insert into change_log (at, actor, entity, action, summary) values ('2024-05-05', 'Test', 'race', 'x', 'purga vieja'), (now(), 'Test', 'race', 'x', 'purga reciente');
set role anon;
select pg_temp.expect_fail($q$select admin_purge_counts(2024)$q$, 'limpieza: anónimo no puede');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ee', false);
select pg_temp.expect_fail($q$select admin_purge(2024, array['races'])$q$, 'limpieza: un usuario sin ser dirección no puede');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check((admin_purge_counts(2024)->>'races')::int >= 2 and (admin_purge_counts(2024)->>'regs')::int >= 1 and (admin_purge_counts(2024)->>'cars')::int = 1 and (admin_purge_counts(2024)->>'notes')::int = 1 and (admin_purge_counts(2024)->>'circuits')::int = 1, 'limpieza: la vista previa cuenta lo que se borraría');
select pg_temp.check(exists (select 1 from races where name = 'Purga Antigua'), 'limpieza: la vista previa no borra nada');
select pg_temp.expect_fail($q$select admin_purge(2024, array['todo'])$q$, 'limpieza: categoría desconocida rechazada');
select pg_temp.expect_fail($q$select admin_purge(1900, array['races'])$q$, 'limpieza: año no válido rechazado');
-- solo marcas: las carreras siguen
select admin_purge(2024, array['marks']);
select pg_temp.check(exists (select 1 from races where name = 'Purga Antigua') and not exists (select 1 from chronicles where race_key like '2024-12-10%') and exists (select 1 from chronicles where race_key like '2025-06-01%'), 'limpieza: solo las marcas, y solo las de hasta 2024');
select pg_temp.check(not exists (select 1 from social_posts where key like '%2024-12-10%') and exists (select 1 from social_posts where key like '2025-06-01%'), 'limpieza: publicaciones marcadas, hasta 2024');
-- todo
select admin_purge(2024, array['races','regs','marks','log']);
select pg_temp.check(not exists (select 1 from races where name in ('Purga Antigua', 'Purga Dic2024')), 'limpieza: borra las carreras de hasta 2024');
select pg_temp.check(exists (select 1 from races where name = 'Purga Continua') and exists (select 1 from races where name = 'Purga 2025'), 'limpieza: conserva la que se prolonga a 2025 y las de después');
select pg_temp.check(not exists (select 1 from results x join races r on r.id = x.race_id where r.name in ('Purga Antigua', 'Purga Dic2024')) and exists (select 1 from results x join races r on r.id = x.race_id where r.name = 'Purga Continua'), 'limpieza: sus resultados siguen a su carrera');
select pg_temp.check(not exists (select 1 from registrations where name = 'Purga Insc 2024') and exists (select 1 from registrations where name = 'Purga Insc futura'), 'limpieza: inscripciones antiguas fuera, futuras se quedan');
reset role;
select pg_temp.check((select count(*) from car_offers where registration_id = '20000000-0000-0000-0000-0000000000f5') = 0 and (select count(*) from runner_entry_notes where registration_id = '20000000-0000-0000-0000-0000000000f5') = 0, 'limpieza: coches y notas de las inscripciones borradas se van con ellas');
select pg_temp.check(not exists (select 1 from circuit_podiums where circuit = 'Circuito Purga' and year = 2024) and exists (select 1 from circuit_podiums where circuit = 'Circuito Purga' and year = 2025), 'limpieza: podios de circuito hasta 2024');
select pg_temp.check(not exists (select 1 from change_log where summary = 'purga vieja') and exists (select 1 from change_log where summary = 'purga reciente') and exists (select 1 from change_log where entity = 'purga' and summary like 'borró datos hasta 2024%'), 'limpieza: historial antiguo fuera, el reciente y el aviso de la propia limpieza se quedan');
reset role;
update runners set kit_jersey = 'M', kit_bibs = 'L' where code = 'codigo-valorador-dos-02';
set role anon;
select pg_temp.check(runner_my_kit('codigo-valorador-dos-02') = '{"jersey": "M", "bibs": "L", "socks": null}'::jsonb, 'ropa: el corredor ve sus tallas');
select pg_temp.check(runner_my_kit('codigo-valorador-uno-01') = '{"jersey": null, "bibs": null, "socks": null}'::jsonb, 'ropa: sin tallas devuelve vacío');
select pg_temp.expect_fail($q$select runner_my_kit('codigo-falso')$q$, 'ropa: enlace falso no lee');
select pg_temp.expect_fail($q$select kit_jersey from runners$q$, 'ropa: anónimo no lee la tabla');
select runner_chronicle_send('codigo-valorador-dos-02', '2026-03-01|cronica test', 'Cronica Test', '2026-03-01', 'Una cronica de prueba', 'AAAA', 'BBBB');
select pg_temp.check((select (j->0->>'body') = 'Una cronica de prueba' and (j->0->>'status') = 'enviada' and (j->0->>'photos')::int = 2 from (select runner_chronicle_posts('codigo-valorador-dos-02') j) q), 'cronicas: el corredor ve la suya con 2 fotos');
select pg_temp.check(runner_chronicle_posts('codigo-valorador-uno-01') = '[]'::jsonb, 'cronicas: no ve las de otro');
select pg_temp.check(runner_chronicles('codigo-valorador-dos-02') ? '2026-03-01|cronica test', 'cronicas: al enviarla queda como pasada');
select runner_chronicle_send('codigo-valorador-dos-02', '2026-03-01|cronica test', 'Cronica Test', '2026-03-01', 'Texto corregido', null, null);
select pg_temp.check((select (j->0->>'body') = 'Texto corregido' and (j->0->>'photos')::int = 2 from (select runner_chronicle_posts('codigo-valorador-dos-02') j) q), 'cronicas: editar el texto conserva las fotos');
select pg_temp.expect_fail($q$select runner_chronicle_send('codigo-falso', 'k-123', 'x', null, 'texto', null, null)$q$, 'cronicas: enlace falso no envia');
select pg_temp.expect_fail($q$select runner_chronicle_send('codigo-valorador-dos-02', 'k-123', 'x', null, '   ', null, null)$q$, 'cronicas: texto vacio no vale');
select pg_temp.expect_fail($q$select count(*) from chronicle_photos$q$, 'cronicas: el anonimo no lee las fotos');
select pg_temp.expect_fail($q$select count(*) from chronicle_posts$q$, 'cronicas: el anonimo no lee la tabla');
reset role;
update chronicle_posts set status = 'lista' where race_key = '2026-03-01|cronica test';
set role anon;
select pg_temp.expect_fail($q$select runner_chronicle_send('codigo-valorador-dos-02', '2026-03-01|cronica test', 'x', null, 'cambio tardio', null, null)$q$, 'cronicas: ya revisada, el corredor no la cambia');
reset role;
-- ===== Corrección automática de crónicas =====
insert into settings (key, value) values ('sponsors', '{"handles": ["@patro_uno", "@patro_dos"]}') on conflict (key) do update set value = excluded.value;
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-01|ia sin clave', 'Carrera IA', '2026-04-01', 'Sin clave no se manda nada', 'AAAA', null);
reset role;
select pg_temp.check((select ai_state is null and ai_req is null from chronicle_posts where race_key = '2026-04-01|ia sin clave'), 'ia: sin clave en Vault no se manda nada');
insert into vault.decrypted_secrets values ('anthropic_key', 'sk-test-123');
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-02|ia con clave', 'Carrera IA 2', '2026-04-02', 'Mi cronica con faltas de ortografia', 'AAAA', null);
reset role;
select pg_temp.check((select ai_state = 'pendiente' and ai_req is not null and ai_tries = 1 from chronicle_posts where race_key = '2026-04-02|ia con clave'), 'ia: al enviar la crónica se manda a Claude');
select pg_temp.check((select headers->>'x-api-key' = 'sk-test-123' and url = 'https://api.anthropic.com/v1/messages' and body->>'model' = 'claude-opus-5-5' and body->'thinking'->>'type' = 'adaptive' and body->'output_config'->>'effort' = 'high' and (body->>'max_tokens')::int >= 4000 and headers->>'anthropic-beta' = 'server-side-fallback-2026-07-01' and body::text like '%@patro_uno%' and body::text like '%Mi cronica con faltas%' from net.calls order by id desc limit 1), 'ia: petición con clave, modelo (Opus, pensamiento adaptativo y esfuerzo alto), texto y etiquetas');
select pg_temp.check((select body::text not like '%Valorador Dos%' from net.calls order by id desc limit 1), 'ia: sin carrera en la base de datos solo viaja el nombre de pila');
select pg_temp.check((select body->>'system' like '%CC Hinaco Prats%' and body->>'system' like '%Resultados del equipo%' and body->>'system' like '%➔ Xº cat.%' and body->>'system' like '%Gracias al apoyo de nuestros patrocinadores%' and body->>'system' like '%@patro_uno @patro_dos%' from net.calls order by id desc limit 1), 'guion: las instrucciones siguen el guion del club (titular, contexto, resultados, crónica, cierre y patrocinadores)');
insert into net._http_response select ai_req, 200, '{"content":[{"type":"thinking","thinking":""},{"type":"text","text":"Mi crónica corregida.\n\n@patro_uno @patro_dos"}]}', null from chronicle_posts where race_key = '2026-04-02|ia con clave';
set role anon;
select pg_temp.expect_fail($q$select admin_chronicle_ai_collect()$q$, 'ia: el anónimo no recoge respuestas');
select pg_temp.expect_fail($q$select chronicle_ai_queue('00000000-0000-0000-0000-000000000000')$q$, 'ia: el anónimo no manda peticiones');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check(admin_chronicle_ai_collect() = 1, 'ia: dirección recoge la respuesta');
select pg_temp.check((select ai_state = 'hecho' and final_text like 'Mi crónica corregida.%' from chronicle_posts where race_key = '2026-04-02|ia con clave'), 'ia: el texto corregido queda como texto final');
select pg_temp.check((select ai_error is null from chronicle_posts where race_key = '2026-04-02|ia con clave'), 'ia: si sale bien no queda motivo de error');
select set_config('request.jwt.claim.sub', '', false);
reset role;
update chronicle_posts set final_text = 'Texto de dirección' where race_key = '2026-04-02|ia con clave';
set role anon;
reset role; update chronicle_posts set edits = 0 where race_key = '2026-04-02|ia con clave'; set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-02|ia con clave', 'Carrera IA 2', '2026-04-02', 'Cronica editada otra vez', null, null);
reset role; update chronicle_posts set edits = 0 where race_key = '2026-04-02|ia con clave'; set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-02|ia con clave', 'Carrera IA 2', '2026-04-02', 'Cronica editada tres', null, null);
reset role; update chronicle_posts set edits = 0 where race_key = '2026-04-02|ia con clave'; set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-02|ia con clave', 'Carrera IA 2', '2026-04-02', 'Cronica editada cuatro', null, null);
reset role;
select pg_temp.check((select ai_tries = 3 from chronicle_posts where race_key = '2026-04-02|ia con clave'), 'ia: máximo 3 peticiones por crónica');
select pg_temp.check((select final_text = 'Texto de dirección' from chronicle_posts where race_key = '2026-04-02|ia con clave'), 'ia: nunca pisa el texto que dirección ya puso');
update chronicle_posts set status = 'lista' where race_key = '2026-04-02|ia con clave';
select pg_temp.check((select count(*) from net.calls) = 3, 'ia: ya revisada no se vuelve a mandar');
-- Errores de la API: queda anotado el motivo (HTTP y mensaje) para la dirección
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-03|ia sin saldo', 'Carrera IA 3', '2026-04-03', 'Cronica sin saldo', null, null);
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-04|ia caducada', 'Carrera IA 4', '2026-04-04', 'Cronica caducada', null, null);
select runner_chronicle_send('codigo-valorador-dos-02', '2026-04-05|ia sin red', 'Carrera IA 5', '2026-04-05', 'Cronica sin red', null, null);
select pg_temp.expect_fail($q$select chronicle_ai_collect_all()$q$, 'ia: el anónimo no puede lanzar la recogida interna');
reset role;
set role authenticated;
select pg_temp.expect_fail($q$select chronicle_ai_collect_all()$q$, 'ia: un usuario autenticado tampoco puede lanzar la recogida interna');
reset role;
insert into net._http_response select ai_req, 400, '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}', null from chronicle_posts where race_key = '2026-04-03|ia sin saldo';
insert into net._http_response select ai_req, null, null, 'Timeout of 60000 ms reached' from chronicle_posts where race_key = '2026-04-05|ia sin red';
update chronicle_posts set ai_at = now() - interval '7 hours' where race_key = '2026-04-04|ia caducada';
select pg_temp.check(chronicle_ai_collect_all() = 3, 'ia: la recogida automática (pg_cron) recoge sin que nadie abra la app');
select pg_temp.check((select ai_state = 'error' and ai_error = 'HTTP 400: Your credit balance is too low' from chronicle_posts where race_key = '2026-04-03|ia sin saldo'), 'ia: error de la API con código y mensaje');
select pg_temp.check((select ai_state = 'error' and ai_error like 'sin respuesta%' from chronicle_posts where race_key = '2026-04-04|ia caducada'), 'ia: respuesta caducada (más de 30 min sin ella) queda como error con motivo');
select pg_temp.check((select ai_state = 'error' and ai_error = 'sin conexión: Timeout of 60000 ms reached' from chronicle_posts where race_key = '2026-04-05|ia sin red'), 'ia: fallo de red con su motivo');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select admin_chronicle_ai_retry(id) from chronicle_posts where race_key = '2026-04-03|ia sin saldo';
select pg_temp.check((select ai_state = 'pendiente' and ai_error is null from chronicle_posts where race_key = '2026-04-03|ia sin saldo'), 'ia: al reintentar se borra el motivo anterior');
select set_config('request.jwt.claim.sub', '', false);
reset role;
-- los datos de la carrera y del resultado viajan con la crónica
insert into vault.decrypted_secrets values ('anthropic_key', 'sk-test-123');
insert into races (id, name, date, place, province, modality, km, elevation) values ('00000000-0000-0000-0000-0000000000d1', 'Carrera Datos', '2026-05-01', 'Lleida', 'Lleida', 'BTT', 70, 1200);
insert into results (race_id, runner_id, runner_name, category, position, general_position, time_seconds)
  select '00000000-0000-0000-0000-0000000000d1', id, name, 'M40', case when code = 'codigo-valorador-dos-02' then 3 else 1 end, case when code = 'codigo-valorador-dos-02' then 12 else null end, case when code = 'codigo-valorador-dos-02' then 9005 else 8000 end
  from runners where code in ('codigo-valorador-dos-02', 'codigo-valorador-uno-01');
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-05-01|carrera datos', 'Carrera Datos', '2026-05-01', 'Lo pase fatal en la subida pero acabe feliz', null, null);
reset role;
select pg_temp.check((select (body #>> '{messages,0,content}') like '%Lugar: Lleida, Lleida%' and (body #>> '{messages,0,content}') like '%Distancia: 70.0 km%' and (body #>> '{messages,0,content}') like '%Valorador Dos (M40): 3º en su categoría, 12º en la general, 2:30:05%' from net.calls order by id desc limit 1), 'ia: la petición lleva lugar, distancia y la fila de resultados con puestos y tiempo');
select pg_temp.check((select c like '%Participantes del club (clasificación):%' and c like '%- Valorador Uno (M40): 1º en su categoría, 2:13:20%' and c like '%Lo pase fatal%' and position('Valorador Dos (M40)' in c) < position('Valorador Uno (M40)' in c) from (select body #>> '{messages,0,content}' as c from net.calls order by id desc limit 1) q), 'ia: lleva a todos los del club ordenados por la general, con su resultado, y lo que cuenta el corredor');
delete from vault.decrypted_secrets;
set role anon;
reset role;
-- ===== Crónica con los resultados del grupo =====
insert into runners (id, name, code) values ('10000000-0000-0000-0000-0000000000a3', 'Grupo Tres', 'codigo-grupo-tres-03');
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000a1', 'Carrera Grupo', current_date - 3);
insert into registration_entries (registration_id, runner_id, category)
  select '20000000-0000-0000-0000-0000000000a1', id, 'M40' from runners where code in ('codigo-valorador-uno-01', 'codigo-valorador-dos-02');
update registration_entries set self_position = 5, self_general_position = 20, self_time_seconds = 7000
 where registration_id = '20000000-0000-0000-0000-0000000000a1' and runner_id = (select id from runners where code = 'codigo-valorador-dos-02');
set role anon;
select pg_temp.check(jsonb_array_length(runner_race_group('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000a1')) = 2 and (runner_race_group('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000a1')->0->>'me')::boolean, 'grupo: ve a los del club en la carrera, el primero soy yo');
select pg_temp.expect_fail($q$select runner_race_group('codigo-grupo-tres-03', 'reg', '20000000-0000-0000-0000-0000000000a1')$q$, 'grupo: quien no corrió no ve el grupo');
select pg_temp.expect_fail($q$select runner_chronicle_send('codigo-grupo-tres-03', '2026-01-01|carrera grupo', 'Carrera Grupo', null, 'texto de prueba', null, null, 'reg', '20000000-0000-0000-0000-0000000000a1', '[]')$q$, 'grupo: quien no corrió no manda resultados');
select pg_temp.expect_fail($q$select runner_chronicle_send('codigo-valorador-dos-02', '2026-01-01|carrera grupo', 'Carrera Grupo', null, 'texto de prueba', null, null, 'reg', '20000000-0000-0000-0000-0000000000a1', jsonb_build_array(jsonb_build_object('runner_id', '10000000-0000-0000-0000-0000000000a3', 'position', 9, 'general', 3, 'time', 7000)))$q$, 'grupo: la general no puede ser mejor que el puesto');
reset role;
select id as uno_id from runners where code = 'codigo-valorador-uno-01' \gset
select id as dos_id from runners where code = 'codigo-valorador-dos-02' \gset
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-01-01|carrera grupo', 'Carrera Grupo', null, 'La crónica de todos', null, null, 'reg', '20000000-0000-0000-0000-0000000000a1',
  jsonb_build_array(jsonb_build_object('runner_id', :'uno_id'::text, 'position', 1, 'general', 4, 'time', 6500), jsonb_build_object('runner_id', :'dos_id'::text, 'position', 1, 'general', 4, 'time', 6500)));
reset role;
select pg_temp.check((select self_position = 1 and self_general_position = 4 and self_time_seconds = 6500 from registration_entries where registration_id = '20000000-0000-0000-0000-0000000000a1' and runner_id = (select id from runners where code = 'codigo-valorador-uno-01')), 'grupo: al enviar la crónica queda puesto el resultado del compañero');
select pg_temp.check((select self_position = 5 and self_time_seconds = 7000 from registration_entries where registration_id = '20000000-0000-0000-0000-0000000000a1' and runner_id = (select id from runners where code = 'codigo-valorador-dos-02')), 'grupo: nunca pisa un resultado ya puesto ni el del propio autor');
select pg_temp.check(exists (select 1 from change_log where summary like 'puso el resultado de Valorador Uno: 1º en Carrera Grupo'), 'grupo: queda anotado en el historial quién lo puso');
reset role;
-- plazo de 2 días: no se pueden poner los resultados de otros si la carrera fue ayer
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000c9', 'Carrera Reciente', current_date - 1);
insert into registration_entries (registration_id, runner_id, category)
  select '20000000-0000-0000-0000-0000000000c9', id, 'M40' from runners where code in ('codigo-valorador-uno-01', 'codigo-valorador-dos-02');
set role anon;
select pg_temp.expect_fail(format($q$select runner_chronicle_send('codigo-valorador-dos-02', 'k-reciente', 'Carrera Reciente', null, 'texto de prueba', null, null, 'reg', '20000000-0000-0000-0000-0000000000c9', jsonb_build_array(jsonb_build_object('runner_id', %L, 'position', 2, 'general', 6, 'time', 7000)))$q$, :'uno_id'), 'plazo: los 2 primeros días cada uno pone su resultado');
select runner_chronicle_send('codigo-valorador-dos-02', 'k-reciente', 'Carrera Reciente', null, 'texto de prueba', null, null, 'reg', '20000000-0000-0000-0000-0000000000c9', '[]');
select pg_temp.check(true, 'plazo: sin resultados de otros se puede enviar');
set role anon;
reset role;
-- ===== Abandonos =====
insert into vault.decrypted_secrets values ('anthropic_key', 'sk-test-123');
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000d1', 'Carrera Abandono', current_date - 5);
insert into registration_entries (registration_id, runner_id, category)
  select '20000000-0000-0000-0000-0000000000d1', id, 'M40' from runners where code in ('codigo-valorador-uno-01', 'codigo-valorador-dos-02');
set role anon;
select runner_report_result('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000d1', null, null, null, null, true);
select pg_temp.check((select (g->'my_result'->>'dnf')::boolean and (g->'my_result'->>'position') is null from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Carrera Abandono'), 'abandono: queda como resultado puesto (sin puesto) en su pantalla');
select pg_temp.expect_fail($q$select runner_report_result('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000d1', null, null, null, 7000, false)$q$, 'abandono: sin abandono el puesto es obligatorio');
select runner_report_result('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000d1', 4, 'M40', null, 7200, false);
select pg_temp.check((select (g->'my_result'->>'dnf')::boolean = false and (g->'my_result'->>'position')::int = 4 from jsonb_array_elements(runner_view('codigo-valorador-dos-02')->'registrations') g where g->>'name' = 'Carrera Abandono'), 'abandono: se puede corregir poniendo un puesto');
select runner_report_result('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000d1', null, null, null, null, true);
-- el compañero abandona y lo marca quien escribe la crónica (carrera de hace 5 días)
reset role;
select id as uno_id2 from runners where code = 'codigo-valorador-uno-01' \gset
select to_char(current_date - 5, 'YYYY-MM-DD') || '|carrera abandono' as k_ab \gset
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', :'k_ab', 'Carrera Abandono', null, 'Hubo abandonos', null, null, 'reg', '20000000-0000-0000-0000-0000000000d1',
  jsonb_build_array(jsonb_build_object('runner_id', :'uno_id2'::text, 'dnf', true)));
reset role;
select pg_temp.check((select self_dnf and self_position is null and self_time_seconds is null from registration_entries where registration_id = '20000000-0000-0000-0000-0000000000d1' and runner_id = :'uno_id2'), 'abandono: quien escribe la crónica puede marcar el abandono de un compañero');
select pg_temp.check(exists (select 1 from change_log where summary like 'marcó que Valorador Uno abandonó en Carrera Abandono'), 'abandono: queda anotado en el historial');
select pg_temp.check((select (body #>> '{messages,0,content}') like '%abandonó%' from net.calls order by id desc limit 1), 'abandono: Claude recibe que abandonó');
-- al pasar la inscripción a resultados, el abandono se conserva
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select promote_registration('20000000-0000-0000-0000-0000000000d1');
select set_config('request.jwt.claim.sub', '', false);
reset role;
select pg_temp.check((select count(*) = 2 and bool_and(dnf) and bool_and(position is null) from results where race_id = (select id from races where name = 'Carrera Abandono')), 'abandono: pasa a resultados como abandono, sin puesto');
set role anon;
reset role;
-- ===== Datos de la dirección en la crónica =====
insert into vault.decrypted_secrets values ('anthropic_key', 'sk-test-123') on conflict do nothing;
update chronicle_posts set admin_notes = 'Pinchó a 10 km de meta y perdió 3 minutos', status = 'lista', ai_tries = 3 where race_key = '2026-05-01|carrera datos';
select id as post_dd from chronicle_posts where race_key = '2026-05-01|carrera datos' \gset
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select admin_chronicle_ai_retry(:'post_dd');
select set_config('request.jwt.claim.sub', '', false);
reset role;
select pg_temp.check((select (body #>> '{messages,0,content}') like '%DATOS ADICIONALES DE LA DIRECCIÓN%Pinchó a 10 km de meta y perdió 3 minutos%' and (body #>> '{system}') like '%DATOS ADICIONALES%' from net.calls order by id desc limit 1), 'direccion: volver a crear manda los datos extra, aunque estuviera como lista');
select pg_temp.check((select ai_state = 'pendiente' and ai_tries = 1 from chronicle_posts where id = :'post_dd'), 'direccion: tras volver a crear queda pendiente de respuesta');
select pg_temp.expect_fail($q$update chronicle_posts set admin_notes = repeat('x', 2001)$q$, 'direccion: los datos extra tienen un tope de 2000 letras');
set role anon;
reset role;
-- ===== Medios de comunicación =====
set role anon;
select pg_temp.expect_fail($q$select count(*) from media_mentions$q$, 'medios: el anónimo no lee');
select pg_temp.expect_fail($q$insert into media_mentions (race_key, race_name, race_date, medium, published_on) values ('2026-03-01|x', 'X', '2026-03-01', 'Diario', '2026-03-03')$q$, 'medios: el anónimo no escribe');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into media_mentions (race_key, race_name, race_date, medium, kind, published_on, url) values ('2026-03-01|carrera medios', 'Carrera Medios', '2026-03-01', 'Diario del Alto Aragón', 'prensa', '2026-03-03', 'https://example.com/noticia');
select pg_temp.check((select count(*) = 1 and bool_and(kind = 'prensa') from media_mentions), 'medios: dirección anota una aparición');
select pg_temp.expect_fail($q$insert into media_mentions (race_key, race_name, race_date, medium, kind, published_on) values ('2026-03-01|y', 'Y', '2026-03-01', 'Radio', 'podcast', '2026-03-03')$q$, 'medios: el tipo tiene que ser uno de la lista');
select pg_temp.expect_fail($q$insert into media_mentions (race_key, race_name, race_date, medium, published_on) values ('2026-03-01|y', 'Y', '2026-03-01', '   ', '2026-03-03')$q$, 'medios: el medio no puede estar vacío');
select set_config('request.jwt.claim.sub', '', false);
reset role;
set role anon;
reset role;
-- ===== Resultados cerrados al publicar =====
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000f1', 'Carrera Cerrada', current_date - 6);
insert into registration_entries (registration_id, runner_id, category, self_position, self_general_position, self_time_seconds)
  select '20000000-0000-0000-0000-0000000000f1', id, 'M40', case when code = 'codigo-valorador-dos-02' then 3 else null end, case when code = 'codigo-valorador-dos-02' then 9 else null end, case when code = 'codigo-valorador-dos-02' then 7000 else null end
  from runners where code in ('codigo-valorador-uno-01', 'codigo-valorador-dos-02');
select to_char(current_date - 6, 'YYYY-MM-DD') || '|carrera cerrada' as k_cer \gset
set role anon;
select runner_report_result('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000f1', 4, 'M40', null, 7100, false);
select pg_temp.check(true, 'cerrado: antes de publicar se puede cambiar el resultado');
reset role;
insert into chronicle_posts (runner_id, race_key, race_name, body, status) select id, :'k_cer', 'Carrera Cerrada', 'texto', 'publicada' from runners where code = 'codigo-valorador-dos-02';
insert into chronicles (runner_id, race_key) select id, :'k_cer' from runners where code = 'codigo-valorador-dos-02';
set role anon;
select pg_temp.expect_fail($q$select runner_report_result('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000f1', 2, 'M40', null, 7000, false)$q$, 'cerrado: publicada en redes, ya no se cambia el resultado');
select pg_temp.expect_fail($q$select runner_report_result('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000f1', null, null, null, null, true)$q$, 'cerrado: ni siquiera marcando abandono');
select pg_temp.expect_fail($q$select runner_set_general('codigo-valorador-dos-02', 'reg', '20000000-0000-0000-0000-0000000000f1', 12)$q$, 'cerrado: ni el puesto en la general');
select runner_report_result('codigo-valorador-uno-01', 'reg', '20000000-0000-0000-0000-0000000000f1', 6, 'M40', null, 7300, false);
select pg_temp.check(true, 'cerrado: quien aún no tenía resultado sí puede ponerlo');
select pg_temp.expect_fail($q$select runner_report_result('codigo-valorador-uno-01', 'reg', '20000000-0000-0000-0000-0000000000f1', 5, 'M40', null, 7200, false)$q$, 'cerrado: y una vez puesto, ya queda cerrado');
reset role;
set role anon;
select pg_temp.check((select (e->>'pub')::boolean from jsonb_array_elements(runner_chronicles_team('codigo-valorador-uno-01')) e where e->>'key' = :'k_cer'), 'cerrado: la app sabe qué carreras están publicadas');
select pg_temp.check((select (e->>'pub_at') is not null from jsonb_array_elements(runner_chronicles_team('codigo-valorador-uno-01')) e where e->>'key' = :'k_cer'), 'crónicas del equipo: devuelve cuándo se publicó');
select pg_temp.check((select (e->>'pub') = 'true' and e ? 'text' from jsonb_array_elements(runner_chronicles_team('codigo-valorador-uno-01')) e where e->>'key' = :'k_cer'), 'crónicas del equipo: incluye el campo del texto publicado');
select pg_temp.check((select e ? 'url' from jsonb_array_elements(runner_chronicles_team('codigo-valorador-uno-01')) e where e->>'key' = :'k_cer'), 'crónicas del equipo: incluye el enlace del post');
reset role;
-- ===== Etapas de una carrera de varios días =====
insert into registrations (id, name, date, end_date, place, province, modality, km, elevation, price, url) values
  ('30000000-0000-0000-0000-0000000000e1', 'Etapas Prueba', current_date + 20, current_date + 23, 'Roses', 'Girona', 'BTT', 300, 9000, 120, 'https://ejemplo.org/x'),
  ('30000000-0000-0000-0000-0000000000e2', 'Un solo dia', current_date + 20, null, 'Roses', 'Girona', 'BTT', 50, null, null, null);
set role anon;
select runner_set_stages('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e1', jsonb_build_array(
  jsonb_build_object('name', 'Etapa 1', 'date', (current_date + 20)::text, 'km', 80.5, 'elevation', 2100),
  jsonb_build_object('name', 'Etapa 2', 'date', (current_date + 21)::text, 'km', 75, 'elevation', 1900),
  jsonb_build_object('name', '', 'date', (current_date + 22)::text, 'km', 90, 'elevation', 2500),
  jsonb_build_object('name', 'Etapa 4', 'date', (current_date + 23)::text, 'km', 65, 'elevation', 1500)));
select pg_temp.check(true, 'etapas: un corredor puede poner las etapas de una inscripción');
select pg_temp.expect_fail($q$select runner_set_stages('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e1', jsonb_build_array(jsonb_build_object('name', 'X', 'date', (current_date + 40)::text)))$q$, 'etapas: un día fuera de la carrera no vale');
select pg_temp.expect_fail($q$select runner_set_stages('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e2', jsonb_build_array(jsonb_build_object('name', 'X', 'date', (current_date + 20)::text)))$q$, 'etapas: solo en carreras de varios días');
select pg_temp.expect_fail($q$select runner_set_stages('codigo-falso', 'reg', '30000000-0000-0000-0000-0000000000e1', '[]'::jsonb)$q$, 'etapas: enlace falso no vale');
reset role;
select pg_temp.check((select jsonb_array_length(stage_info) = 4 and stage_info->2->>'name' = 'Etapa 3' from registrations where id = '30000000-0000-0000-0000-0000000000e1'), 'etapas: se guardan las 4 (el nombre vacío pasa a «Etapa 3»)');
select pg_temp.check((select km = 310.5 and elevation = 8000 from registrations where id = '30000000-0000-0000-0000-0000000000e1'), 'etapas: los km y el desnivel totales salen de la suma');
set role anon;
select runner_set_stages('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e1', jsonb_build_array(
  jsonb_build_object('name', 'Etapa 1', 'date', (current_date + 20)::text, 'km', 80.5), jsonb_build_object('name', 'Etapa 2', 'date', (current_date + 21)::text)));
select pg_temp.check((select (e->'stage_info') is not null and jsonb_array_length(e->'stage_info') = 2 from jsonb_array_elements(runner_view('codigo-valorador-uno-01')->'registrations') e where e->>'id' = '30000000-0000-0000-0000-0000000000e1'), 'etapas: la pantalla del corredor las recibe');
reset role;
select pg_temp.check((select km = 310.5 from registrations where id = '30000000-0000-0000-0000-0000000000e1'), 'etapas: si no todas tienen km, el total no se toca');
-- pasan a resultados con la carrera (y el pase automático ya no pierde el desnivel)
insert into registrations (id, name, date, end_date, place, province, modality, km, elevation, price, url, stage_info) values
  ('30000000-0000-0000-0000-0000000000e3', 'Etapas Pasada', current_date - 20, current_date - 17, 'Roses', 'Girona', 'BTT', 300, 8000, 90, 'https://ejemplo.org/y',
   jsonb_build_array(jsonb_build_object('name', 'Prólogo', 'date', (current_date - 20)::text, 'km', 8), jsonb_build_object('name', 'Etapa 1', 'date', (current_date - 19)::text, 'km', 90)));
insert into registration_entries (registration_id, runner_id, category, self_position, self_general_position, self_time_seconds)
  select '30000000-0000-0000-0000-0000000000e3', id, 'M40', 5, 12, 40000 from runners where code = 'codigo-valorador-uno-01';
select auto_promote_registrations();
select pg_temp.check((select jsonb_array_length(stage_info) = 2 and stages = '["Prólogo","Etapa 1"]'::jsonb and elevation = 8000 and url = 'https://ejemplo.org/y' from races where name = 'Etapas Pasada'), 'etapas: viajan a resultados con la carrera, con su desnivel y su web');
-- ===== Resultado de cada etapa =====
insert into registrations (id, name, date, end_date, place, province, modality, stage_info) values
  ('30000000-0000-0000-0000-0000000000e5', 'Etapas Mixtas', current_date - 1, current_date + 2, 'Roses', 'Girona', 'BTT',
   jsonb_build_array(jsonb_build_object('name', 'E1', 'date', (current_date - 1)::text), jsonb_build_object('name', 'E2', 'date', current_date::text),
                     jsonb_build_object('name', 'E3', 'date', (current_date + 1)::text), jsonb_build_object('name', 'E4', 'date', (current_date + 2)::text)));
insert into registration_entries (registration_id, runner_id, category) select '30000000-0000-0000-0000-0000000000e5', id, 'M40' from runners where code = 'codigo-valorador-uno-01';
set role anon;
select runner_set_stage_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 1, 3, 11, 7200);
select runner_set_stage_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 2, null, null, 6900);
select pg_temp.check(true, 'etapa: el corredor pone el puesto y el tiempo de una etapa ya corrida (también solo el tiempo)');
select pg_temp.expect_fail($q$select runner_set_stage_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 3, 1, 1, 7000)$q$, 'etapa: una etapa que aún no se ha corrido no tiene resultado');
select pg_temp.expect_fail($q$select runner_set_stage_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 1, 0, 1, 7000)$q$, 'etapa: puesto 0 no vale');
select pg_temp.expect_fail($q$select runner_set_stage_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 9, 1, 1, 7000)$q$, 'etapa: una etapa que no existe no vale');
select pg_temp.expect_fail($q$select runner_set_stage_result('codigo-valorador-dos-02', 'reg', '30000000-0000-0000-0000-0000000000e5', 1, 1, 1, 7000)$q$, 'etapa: solo quien está inscrito');
select pg_temp.expect_fail($q$select runner_set_stage_result('codigo-falso', 'reg', '30000000-0000-0000-0000-0000000000e5', 1, 1, 1, 7000)$q$, 'etapa: enlace falso no vale');
select pg_temp.check((select jsonb_array_length(runner_stage_results('codigo-valorador-uno-01')) = 2 and (runner_stage_results('codigo-valorador-uno-01')->0->>'position')::int = 3 and (runner_stage_results('codigo-valorador-uno-01')->1->>'time')::int = 6900), 'etapa: el corredor lee sus resultados de etapa');
select pg_temp.check((select jsonb_array_length(runner_stage_results('codigo-valorador-dos-02')) = 0), 'etapa: y no ve los de otros');
select runner_set_stage_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 2, null, null, null);
select pg_temp.check((select jsonb_array_length(runner_stage_results('codigo-valorador-uno-01')) = 1), 'etapa: sin puesto ni tiempo se borra');
reset role;
-- La general no debe adelantar la vuelta. Una edición mueve los registros por identidad de etapa.
begin;
set role anon;
select pg_temp.expect_fail($q$select runner_report_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 8, 'M40', 'general')$q$, 'etapa: espera al último día para el resultado final');
select pg_temp.expect_fail($q$select runner_set_stage_result('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', 1, 25, 2, 7200)$q$, 'etapa: el puesto en la general no puede ser menor que el de categoría');
reset role;
update registrations set name = 'Mixtas corregida' where id = '30000000-0000-0000-0000-0000000000e5';
select runner_set_stages('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5',
  jsonb_build_array(jsonb_build_object('name','Prólogo','date',current_date-1)) || stage_info)
  from registrations where id = '30000000-0000-0000-0000-0000000000e5';
select pg_temp.check(exists (select 1 from stage_results where race_key = (current_date-1)::text || '|mixtas corregida' and stage=2 and position=3), 'etapa: renombrar o añadir prólogo no cambia el puesto ni lo desplaza a otra etapa');
select pg_temp.expect_fail($q$select runner_set_stages('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', '[]')$q$, 'etapa: impide quitar etapas con resultados');
rollback;
-- llegan a las estadísticas con la carrera ya en resultados, y no se pierden si se vuelven a crear sus resultados
select id as v_et3 from races where name = 'Etapas Pasada' \gset
set role anon;
select runner_set_stage_result('codigo-valorador-uno-01', 'race', :'v_et3', 1, 4, 9, 2000);
select runner_set_stage_result('codigo-valorador-uno-01', 'race', :'v_et3', 2, 2, 5, 9000);
select pg_temp.check((select r->'results'->0->'stage_positions' = '[4, 2]'::jsonb and r->'results'->0->'stage_times' = '[2000, 9000]'::jsonb and r->'results'->0->'stage_general' = '[9, 5]'::jsonb from jsonb_array_elements(runner_team('codigo-valorador-uno-01')->'races') r where r->>'id' = :'v_et3'), 'etapa: los puestos y tiempos de etapa llegan a las estadísticas del equipo');
reset role;
delete from results where race_id = :'v_et3';
insert into results (race_id, runner_id, runner_name, category, position, self_reported) select :'v_et3', id, name, 'M40', 5, true from runners where code = 'codigo-valorador-uno-01';
set role anon;
select pg_temp.check((select (x->'stage_times') = '[2000, 9000]'::jsonb from jsonb_array_elements(runner_view('codigo-valorador-uno-01')->'my_results') x where x->>'race_id' = :'v_et3'), 'etapa: no se pierden cuando se vuelven a crear los resultados de la carrera');
reset role;
-- por parejas: con quién
set role anon;
select runner_set_pair('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', '  Marta Ejemplo ');
select pg_temp.check((select runner_pairs('codigo-valorador-uno-01')->0->>'partner' = 'Marta Ejemplo'), 'pareja: se guarda el compañero');
select pg_temp.expect_fail($q$select runner_set_pair('codigo-valorador-dos-02', 'reg', '30000000-0000-0000-0000-0000000000e5', 'X')$q$, 'pareja: solo quien está inscrito');
select runner_set_pair('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', '');
select pg_temp.check((select jsonb_array_length(runner_pairs('codigo-valorador-uno-01')) = 0), 'pareja: vacío la quita');
reset role;
-- relevos: equipo de compañeros etiquetados (sin límite), los etiquetados lo ven, solo quien está inscrito, vacío lo quita
select id as v_r_dos from runners where code = 'codigo-valorador-dos-02' \gset
set role anon;
select runner_set_relay('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', jsonb_build_array(jsonb_build_object('id', :'v_r_dos'), jsonb_build_object('name', '  Pere Libre '), jsonb_build_object('name', 'Ana Libre'), jsonb_build_object('name', '')));
select pg_temp.check((select jsonb_array_length(runner_relays('codigo-valorador-uno-01')->0->'members') = 3 and (runner_relays('codigo-valorador-uno-01')->0->>'mine')::boolean), 'relevos: se guardan los 3 compañeros (club y libres), sin vacíos');
select pg_temp.check((select (runner_relays('codigo-valorador-dos-02')->0->>'mine')::boolean = false and runner_relays('codigo-valorador-dos-02')->0->>'owner' is not null), 'relevos: el compañero etiquetado ve el equipo como ajeno');
select pg_temp.expect_fail($q$select runner_set_relay('codigo-valorador-tres-03', 'reg', '30000000-0000-0000-0000-0000000000e5', '[]'::jsonb)$q$, 'relevos: solo quien está inscrito');
select pg_temp.expect_fail($q$select runner_set_relay('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', '{"a":1}'::jsonb)$q$, 'relevos: el equipo tiene que ser una lista');
select runner_set_relay('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', '[]'::jsonb);
select pg_temp.check((select jsonb_array_length(runner_relays('codigo-valorador-uno-01')) = 0 and jsonb_array_length(runner_relays('codigo-valorador-dos-02')) = 0), 'relevos: lista vacía quita el equipo');
reset role;
-- pareja del club: invitación, aceptar copia los resultados, rechazar no copia nada
select id as v_uno from runners where code = 'codigo-valorador-uno-01' \gset
select id as v_dos from runners where code = 'codigo-valorador-dos-02' \gset
insert into registration_entries (registration_id, runner_id, category) values ('30000000-0000-0000-0000-0000000000e5', :'v_dos', 'M40');
select key from (select 'k') s, lateral (select to_char(date, 'YYYY-MM-DD') || '|' || cron_name_key(name) as key from registrations where id = '30000000-0000-0000-0000-0000000000e5') q \gset
set role anon;
select runner_set_pair('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', null, :'v_dos');
select pg_temp.check((select runner_pairs('codigo-valorador-uno-01')->0->>'partner' is not null and runner_pairs('codigo-valorador-uno-01')->0->>'partner_id' = :'v_dos'), 'pareja club: se guarda con el compañero del club (usa su nombre)');
select pg_temp.expect_fail($q$select runner_set_pair('codigo-valorador-uno-01', 'reg', '30000000-0000-0000-0000-0000000000e5', null, '00000000-0000-0000-0000-00000000dead')$q$, 'pareja club: un compañero que no existe no vale');
select pg_temp.check((select jsonb_array_length(runner_pair_invites('codigo-valorador-dos-02')) = 1 and runner_pair_invites('codigo-valorador-dos-02')->0->>'from_id' = :'v_uno' and (runner_pair_invites('codigo-valorador-dos-02')->0->>'stages')::int = 1), 'pareja club: el compañero ve la invitación y cuántas etapas trae');
select pg_temp.check((select jsonb_array_length(runner_stage_results('codigo-valorador-dos-02')) = 0), 'pareja club: sin aceptar no se le carga nada');
select pg_temp.expect_fail($q$select runner_answer_pair('codigo-valorador-dos-02', :'key', '00000000-0000-0000-0000-00000000dead', true)$q$, 'pareja club: no hay invitación de ese corredor');
select runner_answer_pair('codigo-valorador-dos-02', :'key', :'v_uno', true);
select pg_temp.check((select jsonb_array_length(runner_stage_results('codigo-valorador-dos-02')) = 1 and (runner_stage_results('codigo-valorador-dos-02')->0->>'position')::int = 3), 'pareja club: al aceptar se copian los resultados de la pareja');
select pg_temp.check((select runner_pairs('codigo-valorador-dos-02')->0->>'status' = 'confirmada' and runner_pairs('codigo-valorador-uno-01')->0->>'status' = 'confirmada'), 'pareja club: queda confirmada para los dos');
select pg_temp.check((select jsonb_array_length(runner_pair_invites('codigo-valorador-dos-02')) = 0), 'pareja club: la invitación desaparece');
reset role;
update race_pairs set partner_status = null where runner_id = :'v_uno';
delete from race_pairs where runner_id = :'v_dos'; delete from stage_results where runner_id = :'v_dos';
set role anon;
select runner_answer_pair('codigo-valorador-dos-02', :'key', :'v_uno', false);
select pg_temp.check((select runner_pairs('codigo-valorador-uno-01')->0->>'status' = 'rechazada' and jsonb_array_length(runner_stage_results('codigo-valorador-dos-02')) = 0), 'pareja club: al rechazar no se copia nada y el otro lo ve');
reset role;
-- Un móvil antiguo no puede sustituir por otra etapa la que ya tiene un resultado.
select pg_temp.expect_fail($q$select stages_apply('reg', '30000000-0000-0000-0000-0000000000e5', stages_clean(jsonb_build_array(jsonb_build_object('name', 'B', 'date', (current_date + 1)::text), jsonb_build_object('name', 'A', 'date', (current_date - 1)::text)), current_date - 1, current_date + 2))$q$, 'etapas: se bloquea el reemplazo ambiguo con un resultado existente');
-- Actualizar una ficha antigua conserva los resultados y asigna los identificadores.
select stages_apply('reg', id, stages_clean(stage_info, date, end_date)) from registrations where id = '30000000-0000-0000-0000-0000000000e5';
select stage_info->0->>'sid' as first_sid from registrations where id = '30000000-0000-0000-0000-0000000000e5' \gset
-- las etapas se guardan siempre por orden de día
select stages_apply('reg', '30000000-0000-0000-0000-0000000000e5', stages_clean(jsonb_build_array(jsonb_build_object('name', 'B', 'date', (current_date + 1)::text), jsonb_build_object('sid', :'first_sid', 'name', 'A', 'date', (current_date - 1)::text)), current_date - 1, current_date + 2));
select pg_temp.check((select stage_info->0->>'name' = 'A' and stage_info->1->>'name' = 'B' from registrations where id = '30000000-0000-0000-0000-0000000000e5'), 'etapas: se guardan ordenadas por día');
select pg_temp.check(exists (select 1 from stage_results where race_key = :'key' and stage = 1 and position = 3), 'etapas: cambiar el nombre con su identificador conserva el resultado');
-- relevos: el resultado de un miembro del equipo se copia a los demás (sin pisar un resultado distinto ya puesto)
insert into registrations (id, name, date) values ('ee000000-0000-0000-0000-0000000000b1', 'Carrera Relevos A', current_date - 2), ('ee000000-0000-0000-0000-0000000000b2', 'Carrera Relevos B', current_date - 2);
insert into registration_entries (registration_id, runner_id, category)
  select v.g, r.id, 'M40' from runners r, (values ('ee000000-0000-0000-0000-0000000000b1'::uuid), ('ee000000-0000-0000-0000-0000000000b2'::uuid)) v(g) where r.code in ('codigo-valorador-uno-01', 'codigo-valorador-dos-02');
select id as v_rl_dos from runners where code = 'codigo-valorador-dos-02' \gset
set role anon;
select runner_set_relay('codigo-valorador-uno-01', 'reg', 'ee000000-0000-0000-0000-0000000000b1', jsonb_build_array(jsonb_build_object('id', :'v_rl_dos')));
select runner_set_relay('codigo-valorador-uno-01', 'reg', 'ee000000-0000-0000-0000-0000000000b2', jsonb_build_array(jsonb_build_object('id', :'v_rl_dos')));
select runner_report_result('codigo-valorador-uno-01', 'reg', 'ee000000-0000-0000-0000-0000000000b1', 3, 'M40', 'suelta', 3600, false);
reset role;
select pg_temp.check((select self_position = 3 and self_time_seconds = 3600 and not coalesce(self_dnf, false) from registration_entries e join runners r on r.id = e.runner_id where r.code = 'codigo-valorador-dos-02' and e.registration_id = 'ee000000-0000-0000-0000-0000000000b1'), 'relevos: el resultado se copia al compañero del equipo');
set role anon;
select runner_set_general('codigo-valorador-uno-01', 'reg', 'ee000000-0000-0000-0000-0000000000b1', 12);
reset role;
select pg_temp.check((select self_general_position = 12 from registration_entries e join runners r on r.id = e.runner_id where r.code = 'codigo-valorador-dos-02' and e.registration_id = 'ee000000-0000-0000-0000-0000000000b1'), 'relevos: la general también se copia');
set role anon;
select runner_report_result('codigo-valorador-dos-02', 'reg', 'ee000000-0000-0000-0000-0000000000b2', 7, 'M40', 'suelta', 4000, false);
select runner_report_result('codigo-valorador-uno-01', 'reg', 'ee000000-0000-0000-0000-0000000000b2', 3, 'M40', 'suelta', 3600, false);
reset role;
select pg_temp.check((select self_position = 7 from registration_entries e join runners r on r.id = e.runner_id where r.code = 'codigo-valorador-dos-02' and e.registration_id = 'ee000000-0000-0000-0000-0000000000b2'), 'relevos: no pisa un resultado distinto que el compañero ya había puesto');
reset role;
select pg_temp.check((select self_position = 3 from registration_entries e join runners r on r.id = e.runner_id where r.code = 'codigo-valorador-uno-01' and e.registration_id = 'ee000000-0000-0000-0000-0000000000b2'), 'relevos: el resultado propio sigue siendo el suyo');
reset role;
-- ===== Pasar a resultados conserva el puesto en la general =====
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000e1', 'Carrera General', current_date - 9);
insert into registration_entries (registration_id, runner_id, category, self_position, self_general_position, self_time_seconds)
  select '20000000-0000-0000-0000-0000000000e1', id, 'M40', 4, 11, 7000 from runners where code = 'codigo-valorador-uno-01';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select promote_registration('20000000-0000-0000-0000-0000000000e1');
select set_config('request.jwt.claim.sub', '', false);
reset role;
select pg_temp.check((select general_position = 11 and position = 4 from results where race_id = (select id from races where name = 'Carrera General')), 'promoción: pasar a resultados conserva el puesto en la general');
set role anon;
reset role;
-- ===== Publicada: la carrera pasa sola a resultados =====
insert into registrations (id, name, date) values ('20000000-0000-0000-0000-0000000000e2', 'Carrera Publicada Sola', current_date - 3), ('20000000-0000-0000-0000-0000000000e3', 'Carrera Incompleta', current_date - 3), ('20000000-0000-0000-0000-0000000000e4', 'Carrera Futura Pub', current_date + 3);
insert into registration_entries (registration_id, runner_id, category, self_position, self_general_position, self_time_seconds)
  select '20000000-0000-0000-0000-0000000000e2', id, 'M40', 2, 5, 7000 from runners where code in ('codigo-valorador-uno-01', 'codigo-valorador-dos-02');
insert into registration_entries (registration_id, runner_id, category, self_position, self_general_position, self_time_seconds)
  select '20000000-0000-0000-0000-0000000000e3', id, 'M40', case when code = 'codigo-valorador-uno-01' then 2 else null end, case when code = 'codigo-valorador-uno-01' then 5 else null end, case when code = 'codigo-valorador-uno-01' then 7000 else null end from runners where code in ('codigo-valorador-uno-01', 'codigo-valorador-dos-02');
select to_char(current_date - 3, 'YYYY-MM-DD') || '|carrera publicada sola' as k_ps, to_char(current_date - 3, 'YYYY-MM-DD') || '|carrera incompleta' as k_inc \gset
insert into chronicle_posts (runner_id, race_key, race_name, body, status) select id, :'k_ps', 'Carrera Publicada Sola', 'texto', 'lista' from runners where code = 'codigo-valorador-dos-02';
insert into chronicle_posts (runner_id, race_key, race_name, body, status) select id, :'k_inc', 'Carrera Incompleta', 'texto', 'lista' from runners where code = 'codigo-valorador-dos-02';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
update chronicle_posts set status = 'publicada' where race_key in (:'k_ps', :'k_inc');
select set_config('request.jwt.claim.sub', '', false);
reset role;
select pg_temp.check(not exists (select 1 from registrations where name = 'Carrera Publicada Sola') and (select count(*) = 2 from results where race_id = (select id from races where name = 'Carrera Publicada Sola')), 'publicada: con todos los resultados pasa sola a Carreras hechas');
select pg_temp.check(exists (select 1 from registrations where name = 'Carrera Incompleta') and not exists (select 1 from races where name = 'Carrera Incompleta'), 'publicada: si falta un resultado, no pasa y sigue como inscripción');
-- ===== Publicada: no se vuelve a pedir nada a Claude =====
select count(*) as n_ant from net.calls \gset
update chronicle_posts set status = 'publicada', ai_tries = 0 where race_key = '2026-05-01|carrera datos';
select id as post_pub from chronicle_posts where race_key = '2026-05-01|carrera datos' \gset
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select admin_chronicle_ai_retry(:'post_pub');
select set_config('request.jwt.claim.sub', '', false);
reset role;
select pg_temp.check((select count(*) = :n_ant from net.calls), 'publicada: volver a crear no llama a Claude (no gasta)');
reset role;
-- con la carrera en la base de datos llegan el día de la semana, la localidad y cuántos del club corrieron, del mejor puesto al peor
insert into races (id, name, date, place, province, modality, subtype, km, elevation) values ('30000000-0000-0000-0000-0000000000c1', 'Prova del guion', '2026-05-03', 'Barbastro', 'Huesca', 'BTT', 'XCM', 60, 1500);
insert into results (race_id, runner_id, runner_name, category, position, general_position, time_seconds) select '30000000-0000-0000-0000-0000000000c1', id, name, 'M40', 4, 20, 9000 from runners where code = 'codigo-valorador-dos-02';
insert into results (race_id, runner_name, category, position, general_position, time_seconds, runner_id) select '30000000-0000-0000-0000-0000000000c1', name, 'M50', 1, 9, 8400, id from runners where code = 'codigo-valorador-uno-01';
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-05-03|prova del guion', 'Prova del guion', '2026-05-03', 'Mucho barro y una buena remontada', 'AAAA', null);
reset role;
select pg_temp.check((select c like '%Día de la semana: domingo%' and c like '%Localidad: Barbastro%' and c like '%Corredores del club que participaron: 2%' and position('M50' in c) < position('M40' in c) from (select body->'messages'->0->>'content' as c from net.calls order by id desc limit 1) q), 'guion: llegan el día de la semana, la localidad y cuántos del club corrieron, por la general');
-- ===== Medios: foto de una aparición (tabla aparte) =====
reset role;
select id as mm_id from media_mentions where race_key = '2026-03-01|carrera medios' limit 1 \gset
select pg_temp.check((select has_photo = false from media_mentions where id = :'mm_id'), 'medios foto: sin foto por defecto');
insert into media_photos (mention_id, data) values (:'mm_id', 'data:image/jpeg;base64,/9j/4AAQ');
update media_mentions set has_photo = true where id = :'mm_id';
select pg_temp.expect_fail($q$insert into media_photos (mention_id, data) values ('00000000-0000-0000-0000-00000000dead', 'data:image/jpeg;base64,AAAA')$q$, 'medios foto: no vale sin su aparición');
select pg_temp.expect_fail($q$update media_photos set data = 'texto-que-no-es-una-foto' where mention_id = (select mention_id from media_photos limit 1)$q$, 'medios foto: solo imágenes jpeg');
set role anon;
select pg_temp.expect_fail($q$select count(*) from media_photos$q$, 'medios foto: el anónimo no lee');
reset role;
delete from media_mentions where id = :'mm_id';
select pg_temp.check(not exists (select 1 from media_photos), 'medios foto: al borrar la aparición se borra su foto');
-- ===== Crónica: se manda una vez y se edita una sola vez (2 en total), con aviso para la dirección =====
reset role;
set role anon;
select runner_chronicle_send('codigo-valorador-dos-02', '2026-06-06|prova dos envios', 'Prova dos envios', '2026-06-06', 'Primera versión de la crónica con mis dos frases', 'AAAA', null);
select runner_chronicle_send('codigo-valorador-dos-02', '2026-06-06|prova dos envios', 'Prova dos envios', '2026-06-06', 'Segunda versión de la crónica, ya corregida', null, null);
select pg_temp.expect_fail($q$select runner_chronicle_send('codigo-valorador-dos-02', '2026-06-06|prova dos envios', 'Prova dos envios', '2026-06-06', 'Tercera versión: ya no se puede', null, null)$q$, 'crónica: a la tercera no deja');
reset role;
select pg_temp.check((select edits = 1 and body like 'Segunda%' and edited_at is not null from chronicle_posts where race_key = '2026-06-06|prova dos envios'), 'crónica: la edición queda contada (1) y con su fecha, y el texto es el de la segunda versión');
select pg_temp.check(exists (select 1 from change_log where entity = 'chronicle' and summary like 'editó su crónica de Prova dos envios%'), 'crónica: la edición avisa a la dirección en el historial');
set role anon;
select pg_temp.check((select (runner_chronicle_posts('codigo-valorador-dos-02')) @> '[{"key": "2026-06-06|prova dos envios", "edits": 1}]'::jsonb), 'crónica: el corredor ve cuántas ediciones lleva');
reset role;
update chronicle_posts set status = 'lista' where race_key = '2026-06-06|prova dos envios';
set role anon;
select pg_temp.expect_fail($q$select runner_chronicle_send('codigo-valorador-dos-02', '2026-06-06|prova dos envios', 'Prova dos envios', '2026-06-06', 'Ya en proceso', null, null)$q$, 'crónica: en proceso tampoco se edita');
-- ===== Plan de carrera: prioridad y hotel (solo el hotel lo ven los compañeros) =====
reset role;
set role anon;
select runner_plan_save('codigo-valorador-dos-02', '2027-07-10|gran trail', 'Gran Trail', '2027-07-10', 1, true, 'Hotel Vista', '2026-12-01', '2027-07-09', '2027-07-11', 2, 180.50, 'Booking', true, '2027-07-01', 'nota privada');
select pg_temp.check((select (j->0->>'priority')::int = 1 and j->0->>'hotel_name' = 'Hotel Vista' and (j->0->>'rooms')::int = 2 and j->0->>'notes' = 'nota privada' from (select runner_plans('codigo-valorador-dos-02') j) q), 'plan: el corredor ve el suyo completo');
select pg_temp.check(runner_plans('codigo-valorador-uno-01') = '[]'::jsonb, 'plan: no ve el de otro');
select pg_temp.check((select j->0->>'hotel_name' = 'Hotel Vista' and j->0->>'name' is not null and not (j->0 ? 'priority') and not (j->0 ? 'notes') from (select runner_lodging_team('codigo-valorador-uno-01') j) q), 'plan: el compañero ve el hotel pero no la prioridad ni las notas');
select pg_temp.check(runner_lodging_team('codigo-valorador-dos-02') = '[]'::jsonb, 'plan: en el equipo no se ve a uno mismo');
select pg_temp.expect_fail($q$select runner_plan_save('codigo-valorador-dos-02', '2027-07-10|gran trail', 'Gran Trail', '2027-07-10', 4, false, null, null, null, null, null, null, null, null, null, null)$q$, 'plan: prioridad solo 1, 2 o 3');
select pg_temp.expect_fail($q$select runner_plan_save('codigo-valorador-dos-02', '2027-07-10|gran trail', 'Gran Trail', '2027-07-10', 2, true, 'H', null, '2027-07-12', '2027-07-11', 1, 10, null, false, null, null)$q$, 'plan: la salida no puede ser antes de la entrada');
select pg_temp.expect_fail($q$select runner_plan_save('codigo-no-existe', '2027-07-10|gran trail', 'Gran Trail', '2027-07-10', 1, false, null, null, null, null, null, null, null, null, null, null)$q$, 'plan: enlace no válido');
select pg_temp.expect_fail($q$select count(*) from runner_race_plan$q$, 'plan: el anónimo no lee la tabla');
select runner_plan_save('codigo-valorador-dos-02', '2027-07-10|gran trail', 'Gran Trail', '2027-07-10', null, false, null, null, null, null, null, null, null, null, null, null);
select pg_temp.check(runner_plans('codigo-valorador-dos-02') = '[]'::jsonb, 'plan: sin prioridad, hotel ni notas la fila desaparece');
reset role;
-- ===== Hotel compartido: el titular etiqueta, el etiquetado lo ve sin meterlo, el resto del club ve una sola reserva =====
reset role;
select id as sh_dos from runners where code = 'codigo-valorador-dos-02' \gset
select id as sh_uno from runners where code = 'codigo-valorador-uno-01' \gset
set role anon;
select runner_plan_save('codigo-valorador-dos-02', '2027-08-14|trail compartido', 'Trail compartido', '2027-08-14', 2, true, 'Hostal Sol', '2026-12-02', '2027-08-13', '2027-08-15', 1, 200, 'Booking', true, '2027-08-01', 'nota del titular');
select runner_plan_share_set('codigo-valorador-dos-02', '2027-08-14|trail compartido', array[:'sh_uno'::uuid], null);
select pg_temp.check((select (j->0->'shared'->0->>'id') = :'sh_uno' from (select runner_plans('codigo-valorador-dos-02') j) q), 'compartido: el titular ve con quién comparte');
select runner_plan_save('codigo-valorador-dos-02', '2027-08-14|trail compartido', 'Trail compartido', '2027-08-14', 2, true, 'Hostal Sol', '2026-12-02', '2027-08-13', '2027-08-15', 1, 200, 'Booking', true, '2027-08-01', 'nota del titular', 'Benicàssim');
select runner_plan_save('codigo-valorador-dos-02', '2027-08-14|trail compartido', 'Trail compartido', '2027-08-14', 2, true, 'Hostal Sol', '2026-12-02', '2027-08-13', '2027-08-15', 1, 200, 'Booking', true, '2027-08-01', 'nota del titular', 'Benicàssim', 'RES-12345');
select pg_temp.check((select j->0->>'booking_ref' = 'RES-12345' from (select runner_plans('codigo-valorador-dos-02') j) q) and not (select j->0 ? 'booking_ref' from (select runner_plans('codigo-valorador-uno-01') j) q) and (select position('RES-12345' in runner_lodging_team('codigo-grupo-tres-03')::text) = 0), 'nº de reserva: solo lo ve quien reserva (ni el etiquetado ni el club)');
select pg_temp.check((select j->0->>'hotel_town' = 'Benicàssim' from (select runner_plans('codigo-valorador-dos-02') j) q) and (select j->0->>'hotel_town' = 'Benicàssim' from (select runner_lodging_team('codigo-grupo-tres-03') j) q) and (select j->0->>'hotel_town' = 'Benicàssim' from (select runner_plans('codigo-valorador-uno-01') j) q), 'población: la ven el titular, el etiquetado y el club');
select pg_temp.check((select (j->0->>'hotel_name') = 'Hostal Sol' and (j->0->'shared_by'->>'id') = :'sh_dos' and (j->0->>'price')::numeric = 100 and not (j->0 ? 'notes') and not (j->0 ? 'priority') from (select runner_plans('codigo-valorador-uno-01') j) q), 'compartido: el etiquetado ve el hotel con su precio por persona (200 / 2) y sin notas ni prioridad del titular');
select pg_temp.check(runner_lodging_team('codigo-valorador-uno-01') = '[]'::jsonb, 'compartido: el etiquetado no se ve a sí mismo en «alojamiento del club»');
select pg_temp.check((select (j->0->>'price')::numeric = 100 and jsonb_array_length(j->0->'with') = 1 from (select runner_lodging_team('codigo-grupo-tres-03') j) q), 'compartido: el resto del club ve una sola reserva con el precio por persona');
select runner_plan_share_set('codigo-valorador-dos-02', '2027-08-14|trail compartido', array[:'sh_uno'::uuid], 90);
select pg_temp.check((select (j->0->>'price')::numeric = 90 from (select runner_plans('codigo-valorador-uno-01') j) q), 'compartido: el precio por persona puesto a mano manda');
select pg_temp.expect_fail($q$select runner_plan_share_set('codigo-valorador-uno-01', '2027-08-14|trail compartido', array[]::uuid[], null)$q$, 'compartido: solo el titular puede compartir (el otro no tiene hotel en esa carrera)');
select runner_plan_unshare('codigo-valorador-uno-01', :'sh_dos'::uuid, '2027-08-14|trail compartido');
select pg_temp.check(runner_plans('codigo-valorador-uno-01') = '[]'::jsonb, 'compartido: el etiquetado puede quitarse');
select runner_plan_share_set('codigo-valorador-dos-02', '2027-08-14|trail compartido', array[:'sh_uno'::uuid, :'sh_dos'::uuid], null);
select pg_temp.check((select jsonb_array_length(j->0->'shared') = 1 from (select runner_plans('codigo-valorador-dos-02') j) q), 'compartido: no se puede etiquetar a uno mismo');
select runner_plan_save('codigo-valorador-dos-02', '2027-08-14|trail compartido', 'Trail compartido', '2027-08-14', 2, false, null, null, null, null, null, null, null, null, null, 'solo prioridad');
select pg_temp.check((select jsonb_array_length(j->0->'shared') = 0 from (select runner_plans('codigo-valorador-dos-02') j) q) and runner_plans('codigo-valorador-uno-01') = '[]'::jsonb, 'compartido: si el titular quita el hotel, desaparece para todos');
select runner_plan_save('codigo-valorador-dos-02', '2027-08-14|trail compartido', 'Trail compartido', '2027-08-14', null, false, null, null, null, null, null, null, null, null, null, null);
reset role;
select pg_temp.check(not exists (select 1 from runner_plan_share), 'compartido: sin plan no quedan etiquetas');
set role anon;
select pg_temp.expect_fail($q$select count(*) from runner_plan_share$q$, 'compartido: el anónimo no lee la tabla');
reset role;
-- Baja del último inscrito, historial privado de pagos y reinscripción
reset role;
set role anon;
select runner_create_registration('BBBBBBBBBB', jsonb_build_object('name','Carrera Solitaria','date', current_date + 20, 'modality','BTT'), 'Élite') as solit \gset
select runner_set_paid('BBBBBBBBBB', :'solit', true, 25.15, current_date - 1);
select runner_leave('BBBBBBBBBB', :'solit');
select pg_temp.check(runner_view('BBBBBBBBBB')->'payment_history' @> '[{"name":"Carrera Solitaria","paid_amount":25.15}]', 'baja: se conserva el pago');
select pg_temp.check(not (runner_view('codigo-valorador-uno-01')->'payment_history' @> '[{"name":"Carrera Solitaria"}]'), 'baja: el archivo es privado');
select pg_temp.expect_fail('select * from runner_payment_archive', 'archivo: anon sin acceso directo');
reset role;
select pg_temp.check(exists (select 1 from registrations where id = :'solit'), 'baja del creador sin más apuntados: se mantiene la carrera');
select pg_temp.check(exists (select 1 from change_log where entity = 'registration' and action = 'baja' and summary like 'se borró de Carrera Solitaria%'), 'movimientos: queda anotada la baja');
set role anon;
select runner_join('BBBBBBBBBB', :'solit', 'Élite');
reset role;
select pg_temp.check(exists (select 1 from registration_entries where registration_id = :'solit' and paid_amount = 25.15 and paid_at::date = current_date - 1), 'pago recuperado al volver');
delete from registrations where id = :'solit';
select pg_temp.check(exists (select 1 from runner_payment_archive where registration_id = :'solit' and paid_amount = 25.15), 'archivo: también al quitar la inscripción completa');
set role anon;
select runner_create_registration('BBBBBBBBBB', jsonb_build_object('name','Carrera Compartida','date', current_date + 21, 'modality','BTT'), 'Élite') as compart \gset
select runner_join('codigo-valorador-uno-01', :'compart', 'Élite');
reset role;
select pg_temp.check((select count(*) from registration_entries where registration_id = :'compart'::uuid) = 2, 'prep: la carrera compartida tiene 2 apuntados');
set role anon;
select runner_leave('BBBBBBBBBB', :'compart');
reset role;
select pg_temp.check(exists (select 1 from registrations where id = :'compart'), 'baja del creador con más apuntados: la carrera se queda');
set role anon;
reset role;
-- Cierre de temporada: guardar y reabrir modifica solo el año seleccionado.
set role anon;
select pg_temp.expect_fail($q$select admin_save_closing(2027, '{"a":{"total":80,"pagado":105}}', null)$q$, 'cierre: anónimo rechazado');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.expect_fail($q$select admin_save_closing(2027, '{"a":{"total":80,"pagado":105}}', null)$q$, 'cierre: solo dirección');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into settings (key, value) values ('bonus_cierre', '{"2026":{"a":{"saldo":50}}}');
select admin_save_closing(2027, '{"a":{"total":80,"pagado":105}}', null);
select pg_temp.check((select value ? '2027' and value ? '2026' from settings where key = 'bonus_cierre'), 'cierre: respeta años anteriores');
select pg_temp.check((select value->'2027' ? 'at' from settings where key = 'bonus_cierre_meta'), 'cierre: conserva fecha');
select pg_temp.expect_fail($q$select admin_save_closing(2027, '{"a":{"total":0,"pagado":0}}', null)$q$, 'cierre: no sobrescribir al repetir');
select pg_temp.expect_fail($q$select admin_save_closing(2027, null, '{"a":{"total":0,"pagado":0}}')$q$, 'cierre: no reabrir sobre datos desactualizados');
select admin_save_closing(2027, null, '{"a":{"total":80,"pagado":105}}');
select pg_temp.check((select value = '{"2026":{"a":{"saldo":50}}}'::jsonb from settings where key = 'bonus_cierre'), 'reapertura: conserva el anterior');
select pg_temp.check((select value = '{}'::jsonb from settings where key = 'bonus_cierre_meta'), 'reapertura: elimina la fecha');
delete from settings where key in ('bonus_cierre','bonus_cierre_meta');
reset role;

-- El nuevo día de carrera no altera las fechas de la reserva ni rompe el vínculo compartido.
select to_char(current_date + 21, 'YYYY-MM-DD') || '|carrera compartida' as hotel_key \gset
set role anon;
select runner_plan_save('BBBBBBBBBB', :'hotel_key', 'Carrera Compartida', current_date + 21, null, true, 'Hotel A', null, current_date + 20, current_date + 21, 1, 120, null, null, null, null);
reset role;
insert into runner_plan_share (owner_id, race_key, runner_id)
  select a.id, :'hotel_key', b.id from runners a, runners b where a.code = 'BBBBBBBBBB' and b.code = 'codigo-valorador-uno-01';
update registrations set date = current_date + 28 where id = :'compart';
select pg_temp.check(exists (select 1 from runner_race_plan p join runner_plan_share s on p.runner_id = s.owner_id and p.race_key = s.race_key
  where p.race_date = current_date + 28 and p.rescheduled_from = current_date + 21 and p.check_in = current_date + 20), 'hotel: mantiene la reserva y acompañantes, avisa de aplazamiento');
delete from runner_race_plan where race_name = 'Carrera Compartida';
-- ===== Mi ropa: pedidos de ropa de club y de equipo =====
update runners set contract = 'nuevo' where code = 'codigo-valorador-uno-01';
update runners set contract = 'renovacion_sin_licencia' where code = 'BBBBBBBBBB';
set role anon;
select pg_temp.expect_fail($q$select count(*) from clothing_orders$q$, 'ropa: el anónimo no lee los pedidos');
select pg_temp.expect_fail($q$select count(*) from clothing_items$q$, 'ropa: el anónimo no lee el catálogo directamente');
select pg_temp.expect_fail($q$select runner_clothing('NOEXISTE00')$q$, 'ropa: sin enlace válido no hay nada');
select pg_temp.check(jsonb_array_length(runner_clothing('codigo-valorador-uno-01')->'lines') = 4, 'ropa: el corredor ve las cuatro secciones (verano, invierno, calle y equipo)');
select pg_temp.check((select (x->>'included')::int = 2 from jsonb_array_elements(runner_clothing('codigo-valorador-uno-01')->'items') x where x->>'name' = 'Maillot'), 'ropa: contrato nuevo incluye 2 maillots');
select pg_temp.check((select (x->>'included')::int = 0 from jsonb_array_elements(runner_clothing('BBBBBBBBBB')->'items') x where x->>'name' = 'Maillot'), 'ropa: sin licencia no incluye maillot');
select (select x->>'id' from jsonb_array_elements(runner_clothing('codigo-valorador-uno-01')->'items') x where x->>'name' = 'Maillot') as it_mai,
       (select x->>'id' from jsonb_array_elements(runner_clothing('codigo-valorador-uno-01')->'items') x where x->>'name' = 'Camiseta del sponsor') as it_spo,
       (select x->>'id' from jsonb_array_elements(runner_clothing('codigo-valorador-uno-01')->'items') x where x->>'name' = 'Anorak Urban V marino') as it_ano \gset
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'calle', '{"campaign":"anterior","contract":"nuevo","lines":[]}',null)$q$, 'ropa: no anular en otra campaña');
select pg_temp.expect_fail(format('select runner_clothing_save(%L,%L,%L,null)', 'codigo-valorador-uno-01', 'calle',
    jsonb_build_object('campaign','2026-27','contract','nuevo','prices',jsonb_build_object(:'it_ano',29),
      'lines',jsonb_build_array(jsonb_build_object('item', :'it_ano', 'size','M','qty',1)))), 'ropa: rechaza el precio antiguo');
select runner_clothing_save('codigo-valorador-uno-01', 'calle',
  jsonb_build_object('campaign','2026-27','contract','nuevo','prices',jsonb_build_object(:'it_ano',35),
    'lines',jsonb_build_array(jsonb_build_object('item', :'it_ano', 'size', 'L', 'qty', 1), jsonb_build_object('item', :'it_ano', 'size', 'M', 'qty', 2))), 'para mi hijo la M');
select runner_clothing_save('codigo-valorador-uno-01', 'equipo', jsonb_build_array(jsonb_build_object('item', :'it_mai', 'size', 'M', 'qty', 1, 'included', true), jsonb_build_object('item', :'it_mai', 'size', 'L', 'qty', 1, 'included', true),
  jsonb_build_object('item', :'it_mai', 'size', 'M', 'qty', 1, 'included', false)), null);
reset role;
select pg_temp.check((select sum(qty * unit_price) from clothing_order_lines ol join clothing_orders o on o.id = ol.order_id where o.line = 'calle') = 105, 'ropa calle: 3 anoraks a 35 € = 105 €');
select pg_temp.check((select sum(qty * unit_price) from clothing_order_lines ol join clothing_orders o on o.id = ol.order_id where o.line = 'equipo') = 25, 'ropa equipo: los incluidos no se cobran, solo el extra (25 €)');
select pg_temp.check((select kit_jersey = 'M' from runners where code = 'codigo-valorador-uno-01'), 'ropa equipo: la talla del maillot pasa a la ficha');
set role anon;
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'equipo', jsonb_build_array(jsonb_build_object('item', '$q$ || :'it_mai' || $q$', 'size', 'M', 'qty', 3, 'included', true)), null)$q$, 'ropa: no se pueden pedir más incluidas que las del contrato');
select pg_temp.expect_fail($q$select runner_clothing_save('BBBBBBBBBB', 'equipo', jsonb_build_array(jsonb_build_object('item', '$q$ || :'it_mai' || $q$', 'size', 'M', 'qty', 1, 'included', true)), null)$q$, 'ropa: sin licencia no hay maillot incluido');
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'calle', jsonb_build_array(jsonb_build_object('item', '$q$ || :'it_ano' || $q$', 'size', '9XL', 'qty', 1)), null)$q$, 'ropa: talla que no existe rechazada');
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'equipo', jsonb_build_array(jsonb_build_object('item', '$q$ || :'it_ano' || $q$', 'size', 'M', 'qty', 1)), null)$q$, 'ropa: una prenda de calle no se pide en equipo');
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'equipo', jsonb_build_array(jsonb_build_object('item', '$q$ || :'it_spo' || $q$', 'size', 'M', 'qty', 1)), null)$q$, 'ropa: la camiseta del sponsor no se vende como extra');
select runner_clothing_save('BBBBBBBBBB', 'equipo', jsonb_build_array(jsonb_build_object('item', :'it_spo', 'size', 'S', 'qty', 1, 'included', true)), null);
select pg_temp.check(jsonb_array_length(runner_clothing('BBBBBBBBBB')->'orders') = 1 and runner_clothing('BBBBBBBBBB')::text not like '%para mi hijo%', 'ropa: cada corredor ve solo su pedido');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check((select count(*) from clothing_orders) = 3, 'ropa: la dirección ve todos los pedidos');
update clothing_orders set paid = true, paid_on = current_date where line = 'calle';
reset role;
set role anon;
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'calle', '[]'::jsonb, null)$q$, 'ropa: un pedido ya pagado no se puede cambiar');
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'invierno', '[]'::jsonb, null)$q$, 'ropa: invierno empieza cerrado');
select pg_temp.check((select count(*) = 6 from jsonb_array_elements(runner_clothing('codigo-valorador-uno-01')->'items') x where x->>'line' = 'invierno' and x ? 'info'), 'ropa: las 6 prendas de invierno con su ajuste y temperatura');
select runner_clothing_save('BBBBBBBBBB', 'equipo', '[]'::jsonb, null);
select pg_temp.check(jsonb_array_length(runner_clothing('BBBBBBBBBB')->'orders') = 0, 'ropa: lista vacía anula el pedido');
reset role;
update clothing_lines set is_open = false where line = 'equipo';
set role anon;
select pg_temp.expect_fail($q$select runner_clothing_save('codigo-valorador-uno-01', 'equipo', '[]'::jsonb, null)$q$, 'ropa: con el pedido cerrado no se puede cambiar');
reset role;
update clothing_lines set is_open = true, campaign = '2028' where line = 'equipo';
select pg_temp.check(jsonb_array_length(runner_clothing('codigo-valorador-uno-01')->'orders') = 1, 'ropa: al cambiar la campaña, el pedido de equipo anterior ya no sale (se guarda)');
select pg_temp.check((select count(*) from clothing_orders where line = 'equipo') = 1, 'ropa: el pedido anterior sigue guardado');
update clothing_lines set campaign = '2027' where line = 'equipo';
-- Vigilancia diaria (health_report / health_ai_ping)
reset role;
select token as hctok from ig_secret \gset
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select set_config('request.headers', '{}', false);
select pg_temp.expect_fail('select health_report()', 'vigilancia: sin token no se ve el informe');
select pg_temp.expect_fail('select health_ai_ping()', 'vigilancia: sin token no se prueba la clave');
select set_config('request.headers', '{"x-ig-token":"falso"}', false);
select pg_temp.expect_fail('select health_report()', 'vigilancia: token falso rechazado');
select set_config('request.headers', json_build_object('x-ig-token', :'hctok')::text, false);
select health_ai_ping() as hcping \gset
select pg_temp.check(:'hcping' in ('lanzada', 'sin_clave'), 'vigilancia: la prueba de la clave se lanza');
select health_report() as hc \gset
select pg_temp.check((:'hc'::jsonb) ? 'resultados_sospechosos' and (:'hc'::jsonb) ? 'claude_api' and (:'hc'::jsonb) ? 'cron_base', 'vigilancia: el informe trae todas las secciones');
reset role;
update results set time_seconds = 150 where id = (select id from results where dnf = false limit 1);
set role anon;
reset role;
insert into ig_snapshots (kind, key, data) values ('day', to_char(current_date - 5, 'YYYY-MM-DD'), '{"views":1,"reach":1}'), ('day', to_char(current_date - 3, 'YYYY-MM-DD'), '{"views":1}')
  on conflict (kind, key) do update set data = excluded.data;
set role anon;
select pg_temp.check(coalesce((health_report()->'instagram'->'huecos') @> to_jsonb(current_date - 4), false), 'vigilancia: detecta un día sin estadísticas de Instagram');
select pg_temp.check(coalesce((health_report()->'instagram'->'dias_incompletos') @> to_jsonb(current_date - 3), false), 'vigilancia: detecta un día de Instagram a medias (sin alcance)');
select pg_temp.check((select coalesce(bool_or(x->>'problema' like 'tiempo de 150 s%'), false) from jsonb_array_elements(health_report()->'resultados_sospechosos') x), 'vigilancia: detecta un tiempo de 2 min 30 s (horas puestas como minutos)');
select set_config('request.headers', '{}', false);
reset role;

-- ===== Nota de prensa del final de temporada =====
set role anon;
select pg_temp.expect_fail($q$select admin_press_note_request(2031, 'datos')$q$, 'prensa: el anónimo no pide notas');
select pg_temp.expect_fail($q$select admin_press_note_collect()$q$, 'prensa: el anónimo no recoge respuestas');
select pg_temp.expect_fail($q$select press_note_ai_queue('00000000-0000-0000-0000-000000000000')$q$, 'prensa: el anónimo no manda peticiones');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_fail($q$select admin_press_note_request(2031, 'datos')$q$, 'prensa: un usuario que no es dirección no pide notas');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select admin_press_note_request(2031, E'Carreras: 12\nPodios: 5', 'Destaca el trabajo en equipo');
reset role;
select pg_temp.check((select ai_state = 'pendiente' and ai_req is not null and body = '' from press_notes where year = 2031), 'prensa: al pedirla sale hacia Claude y espera la respuesta');
set role anon;
select pg_temp.check((select count(*) from press_notes) = 0, 'prensa: el anónimo no ve ninguna nota (seguridad por filas)');
reset role;
select pg_temp.check((select headers->>'x-api-key' = 'sk-test-123' and body->>'model' = 'claude-opus-5-5' and body->'output_config'->>'effort' = 'high' and (body->>'max_tokens')::int >= 4000 from net.calls order by id desc limit 1), 'prensa: usa Opus con esfuerzo alto y margen para pensar');
select pg_temp.check((select body->>'system' like '%nota de prensa%' and body->>'system' like '%No inventes declaraciones%' and body->'messages'->0->>'content' like '%Carreras: 12%' and body->'messages'->0->>'content' like '%Destaca el trabajo en equipo%' from net.calls order by id desc limit 1), 'prensa: lleva el guion, los datos y lo que la dirección quiere destacar');
insert into net._http_response select ai_req, 200, '{"content":[{"type":"thinking","thinking":""},{"type":"text","text":"Titular de la nota\n\nCuerpo de la nota."}]}', null from press_notes where year = 2031;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check(admin_press_note_collect() = 1, 'prensa: dirección recoge la respuesta');
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_fail($q$select admin_press_note_collect()$q$, 'prensa: quien no es dirección no recoge');
reset role;
select pg_temp.check((select ai_state = 'hecho' and body like 'Titular de la nota%' and ai_error is null from press_notes where year = 2031), 'prensa: el texto de Claude queda como texto de la nota');
-- volver a redactar y que falle (sin saldo): queda el motivo y el texto anterior no se pierde
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select admin_press_note_retry((select id from press_notes where year = 2031));
reset role;
insert into net._http_response select ai_req, 400, '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}', null from press_notes where year = 2031;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select admin_press_note_collect();
reset role;
select pg_temp.check((select ai_state = 'error' and ai_error like 'HTTP 400%credit balance%' and body like 'Titular de la nota%' from press_notes where year = 2031), 'prensa: si falla al volver a redactar, queda el motivo y se conserva el texto anterior');

-- ===== Al publicarse la crónica, la carrera pasa sola a resultados aunque la publique la tarea automática (sin sesión de dirección) =====
insert into registrations (id, name, date) values ('d9000000-0000-0000-0000-000000000001', 'Cronica Promo', current_date - 1), ('d9000000-0000-0000-0000-000000000002', 'Cronica Incompleta', current_date - 1);
insert into registration_entries (registration_id, runner_id, self_position, self_general_position, self_time_seconds) values
  ('d9000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 20, 50, 14880),
  ('d9000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000004', 3, 7, 3000);
insert into registration_entries (registration_id, runner_id) values ('d9000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003');   -- a este todavía le falta el puesto
insert into chronicle_posts (id, runner_id, race_key, race_name, race_date, body, status) values
  ('d9100000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', to_char(current_date - 1, 'YYYY-MM-DD') || '|cronica promo', 'Cronica Promo', current_date - 1, 'x', 'lista'),
  ('d9100000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000004', to_char(current_date - 1, 'YYYY-MM-DD') || '|cronica incompleta', 'Cronica Incompleta', current_date - 1, 'x', 'lista');
select set_config('request.jwt.claim.sub', '', false);   -- sin identificar: así entra la tarea automática
update chronicle_posts set status = 'publicada' where id in ('d9100000-0000-0000-0000-000000000001', 'd9100000-0000-0000-0000-000000000002');   -- sin sesión de dirección, como la tarea automática
select pg_temp.check(not exists (select 1 from registrations where name = 'Cronica Promo') and exists (select 1 from races where name = 'Cronica Promo'), 'crónica publicada: la carrera con todos los puestos pasa sola a resultados, sin sesión de dirección');
select pg_temp.check((select x.position = 20 and x.general_position = 50 and x.time_seconds = 14880 from results x join races r on r.id = x.race_id where r.name = 'Cronica Promo'), 'crónica publicada: conserva puesto, general y tiempo');
select pg_temp.check(exists (select 1 from registrations where name = 'Cronica Incompleta') and not exists (select 1 from races where name = 'Cronica Incompleta'), 'crónica publicada: si a alguien le falta el puesto, la carrera NO pasa todavía');
set role anon;
select pg_temp.expect_fail($q$select promote_registration_internal('d9000000-0000-0000-0000-000000000002')$q$, 'promoción interna: el anónimo no puede llamarla');
select pg_temp.expect_fail($q$select promote_registration('d9000000-0000-0000-0000-000000000002')$q$, 'promoción: sigue exigiendo ser dirección');
reset role;

-- ===== La crónica espera a que estén los resultados de todos los inscritos =====
select set_config('request.jwt.claim.sub', '', false);
insert into registrations (id, name, date) values ('d9000000-0000-0000-0000-000000000011', 'Cronica Espera', current_date - 1), ('d9000000-0000-0000-0000-000000000012', 'Cronica Abandono', current_date - 1);
insert into registration_entries (registration_id, runner_id, self_position, self_general_position, self_time_seconds) values
  ('d9000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000004', 5, 9, 3100),
  ('d9000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000004', 5, 9, 3100);
insert into registration_entries (registration_id, runner_id) values
  ('d9000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000003'),
  ('d9000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000003');
select pg_temp.check(chronicle_missing(to_char(current_date - 1, 'YYYY-MM-DD') || '|cronica espera') = array['Carla Test'], 'espera: la ayuda dice quién falta');
select pg_temp.check(cardinality(chronicle_missing('2020-01-01|no existe')) = 0, 'espera: una carrera sin inscripción (ya en resultados) no bloquea');
update registration_entries set self_dnf = true where registration_id = 'd9000000-0000-0000-0000-000000000012' and runner_id = '10000000-0000-0000-0000-000000000003';
select pg_temp.check(cardinality(chronicle_missing(to_char(current_date - 1, 'YYYY-MM-DD') || '|cronica abandono')) = 0, 'espera: quien no terminó cuenta como resultado');
select count(*) as llamadas0 from net.calls \gset
insert into chronicle_posts (id, runner_id, race_key, race_name, race_date, body, status) values
  ('d9100000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000004', to_char(current_date - 1, 'YYYY-MM-DD') || '|cronica espera', 'Cronica Espera', current_date - 1, 'Salida rapida y buen final', 'enviada');
select pg_temp.check((select ai_state is null and ai_tries = 0 and ai_error = 'espera_resultados' from chronicle_posts where id = 'd9100000-0000-0000-0000-000000000011') and (select count(*) from net.calls) = :llamadas0, 'espera: al enviarla faltando un resultado, Claude no la redacta y queda esperando');
select pg_temp.check((select count(*) from chronicle_posts where id = 'd9100000-0000-0000-0000-000000000011') = 1, 'espera: el texto del corredor se guarda');
select pg_temp.expect_fail($q$update chronicle_posts set status = 'lista' where id = 'd9100000-0000-0000-0000-000000000011'$q$, 'espera: no se puede aprobar mientras falte un resultado');
select chronicle_ai_collect_all();
select pg_temp.check((select ai_state is null from chronicle_posts where id = 'd9100000-0000-0000-0000-000000000011'), 'espera: la recogida no la pone en marcha mientras falte alguien');
update registration_entries set self_position = 7, self_general_position = 20, self_time_seconds = 3300 where registration_id = 'd9000000-0000-0000-0000-000000000011' and runner_id = '10000000-0000-0000-0000-000000000003';
select chronicle_ai_collect_all();
select pg_temp.check((select ai_state = 'pendiente' and ai_tries = 1 from chronicle_posts where id = 'd9100000-0000-0000-0000-000000000011') and (select count(*) from net.calls) = :llamadas0 + 1, 'espera: al entrar el último resultado, la recogida la manda a Claude');
update chronicle_posts set status = 'lista' where id = 'd9100000-0000-0000-0000-000000000011';
select pg_temp.check((select status = 'lista' from chronicle_posts where id = 'd9100000-0000-0000-0000-000000000011'), 'espera: con todos los resultados ya se puede aprobar');
update chronicle_posts set status = 'publicada', post_url = 'https://www.instagram.com/p/prueba/' where id = 'd9100000-0000-0000-0000-000000000011';   -- lo que hace la tarea automática al publicar
select pg_temp.check((select status = 'publicada' from chronicle_posts where id = 'd9100000-0000-0000-0000-000000000011'), 'espera: el paso de la tarea automática (lista a publicada) sigue igual');
\echo TODAS LAS PRUEBAS SQL OK
