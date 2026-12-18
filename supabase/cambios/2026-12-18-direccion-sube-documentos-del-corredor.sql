-- La dirección sube, en nombre de un corredor, su certificado médico o su contrato firmado (cuando se lo pasa a ella).
-- Una sola copia de la lógica: las funciones internas hacen la validación y el guardado; `runner_upload_*` (con el código del
-- corredor) y `admin_upload_*` (dirección) solo comprueban quién llama y las invocan. Mismas reglas que cuando lo sube él.
create or replace function public.upload_medical_internal(p_runner uuid, p_year int, p_filename text, p_mime text, p_b64 text, p_actor text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_name text; v_id uuid; v_data bytea; v_now int := extract(year from now())::int;
begin
  select name into v_name from runners where id = p_runner;
  if v_name is null then raise exception 'no_existe'; end if;
  if p_year is null or p_year not between v_now - 1 and v_now then raise exception 'año_no_valido'; end if;
  if p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png','image/webp') then raise exception 'archivo_no_valido'; end if;
  if p_b64 is null or length(p_b64) > 7000000 then raise exception 'archivo_demasiado_grande'; end if;
  v_data := decode(p_b64, 'base64');
  if length(v_data) = 0 or length(v_data) > 5000000 then raise exception 'archivo_demasiado_grande'; end if;
  delete from runner_documents where runner_id = p_runner and title = 'Revisión médica';   -- solo vale el último certificado
  insert into runner_documents (runner_id, year, title, filename, mime, size, data)
  values (p_runner, p_year, 'Revisión médica', left(coalesce(nullif(btrim(p_filename), ''), 'revision-medica'), 200), p_mime, length(v_data), v_data)
  returning id into v_id;
  update runners set medical_year = p_year where id = p_runner and (medical_year is null or medical_year < p_year);   -- sube el año oficial, nunca lo baja
  perform public.log_change(p_actor, 'runner', p_runner, 'revision_medica_doc', case when p_actor = v_name then 'colgó su certificado de revisión médica' else format('subió el certificado de revisión médica de %s', v_name) end);
  return v_id;
end $$;
revoke all on function public.upload_medical_internal(uuid, int, text, text, text, text) from public, anon, authenticated;

create or replace function public.upload_contract_internal(p_runner uuid, p_year int, p_filename text, p_mime text, p_b64 text, p_actor text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_name text; v_id uuid; v_data bytea; v_now int := extract(year from now())::int;
begin
  select name into v_name from runners where id = p_runner;
  if v_name is null then raise exception 'no_existe'; end if;
  if p_year is null or p_year not between v_now - 1 and v_now + 1 then raise exception 'año_no_valido'; end if;
  if p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png','image/webp') then raise exception 'archivo_no_valido'; end if;
  if p_b64 is null or length(p_b64) > 7000000 then raise exception 'archivo_demasiado_grande'; end if;
  v_data := decode(p_b64, 'base64');
  if length(v_data) = 0 or length(v_data) > 5000000 then raise exception 'archivo_demasiado_grande'; end if;
  delete from runner_documents where runner_id = p_runner and title = 'Contrato firmado' and year = p_year;   -- solo el de esa temporada
  insert into runner_documents (runner_id, year, title, filename, mime, size, data)
  values (p_runner, p_year, 'Contrato firmado', left(coalesce(nullif(btrim(p_filename), ''), 'contrato-firmado'), 200), p_mime, length(v_data), v_data)
  returning id into v_id;
  perform public.log_change(p_actor, 'runner', p_runner, 'contrato_firmado_doc', case when p_actor = v_name then 'colgó su contrato firmado' else format('subió el contrato firmado de %s', v_name) end);
  return v_id;
end $$;
revoke all on function public.upload_contract_internal(uuid, int, text, text, text, text) from public, anon, authenticated;

-- Las del corredor: misma firma y mismos permisos que antes; solo validan el código.
create or replace function public.runner_upload_medical(p_code text, p_year int, p_filename text, p_mime text, p_b64 text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_name text;
begin
  select id, name into v_runner, v_name from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return public.upload_medical_internal(v_runner, p_year, p_filename, p_mime, p_b64, v_name);
end $$;
create or replace function public.runner_upload_contract(p_code text, p_year int, p_filename text, p_mime text, p_b64 text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_name text;
begin
  select id, name into v_runner, v_name from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return public.upload_contract_internal(v_runner, p_year, p_filename, p_mime, p_b64, v_name);
end $$;

-- Las de la dirección: security definer (llaman a las internas, que están cerradas) y solo para quien sea dirección.
create or replace function public.admin_upload_medical(p_runner uuid, p_year int, p_filename text, p_mime text, p_b64 text)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  return public.upload_medical_internal(p_runner, p_year, p_filename, p_mime, p_b64, 'Dirección');
end $$;
revoke all on function public.admin_upload_medical(uuid, int, text, text, text) from public, anon;
grant execute on function public.admin_upload_medical(uuid, int, text, text, text) to authenticated;

create or replace function public.admin_upload_contract(p_runner uuid, p_year int, p_filename text, p_mime text, p_b64 text)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  return public.upload_contract_internal(p_runner, p_year, p_filename, p_mime, p_b64, 'Dirección');
end $$;
revoke all on function public.admin_upload_contract(uuid, int, text, text, text) from public, anon;
grant execute on function public.admin_upload_contract(uuid, int, text, text, text) to authenticated;
