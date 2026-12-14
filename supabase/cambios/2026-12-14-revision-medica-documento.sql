-- Revisión médica: el corredor cuelga su certificado (PDF o foto) para tenerlo a mano mientras esté en vigor.
-- Se guarda en la tabla privada de documentos (`runner_documents`, sin permisos para anon: solo se lee con el código del
-- propio corredor o siendo dirección). La marca es el título exacto «Revisión médica». Sube `runners.medical_year` al año del certificado
-- si es más reciente (nunca lo baja); la dirección puede corregirlo desde la ficha.
create or replace function public.runner_upload_medical(p_code text, p_year int, p_filename text, p_mime text, p_b64 text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_name text; v_id uuid; v_data bytea; v_now int := extract(year from now())::int;
begin
  select id, name into v_runner, v_name from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if p_year is null or p_year not between v_now - 1 and v_now then raise exception 'año_no_valido'; end if;
  if p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png','image/webp') then raise exception 'archivo_no_valido'; end if;
  if p_b64 is null or length(p_b64) > 7000000 then raise exception 'archivo_demasiado_grande'; end if;
  v_data := decode(p_b64, 'base64');
  if length(v_data) = 0 or length(v_data) > 5000000 then raise exception 'archivo_demasiado_grande'; end if;
  delete from runner_documents where runner_id = v_runner and title = 'Revisión médica';   -- solo vale el último certificado
  insert into runner_documents (runner_id, year, title, filename, mime, size, data)
  values (v_runner, p_year, 'Revisión médica', left(coalesce(nullif(btrim(p_filename), ''), 'revision-medica'), 200), p_mime, length(v_data), v_data)
  returning id into v_id;
  update runners set medical_year = p_year where id = v_runner and (medical_year is null or medical_year < p_year);   -- sube el año oficial, nunca lo baja; la dirección puede corregirlo
  perform public.log_change(v_name, 'runner', v_runner, 'revision_medica_doc', 'colgó su certificado de revisión médica');
  return v_id;
end $$;
revoke all on function public.runner_upload_medical(text, int, text, text, text) from public;
grant execute on function public.runner_upload_medical(text, int, text, text, text) to anon, authenticated;
