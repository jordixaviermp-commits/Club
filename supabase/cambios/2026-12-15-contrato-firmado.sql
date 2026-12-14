-- Contrato firmado: el corredor cuelga el suyo (PDF o foto) para tenerlo a mano; la dirección ve todos en Equipo › Contratos.
-- Va a la tabla privada de documentos (`runner_documents`, anon no la lee) con el título exacto «Contrato firmado». Sustituye solo el
-- del mismo año (se conserva el de otras temporadas). No toca el contrato de muestra de la dirección ni los documentos que sube ella.
create or replace function public.runner_upload_contract(p_code text, p_year int, p_filename text, p_mime text, p_b64 text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_runner uuid; v_name text; v_id uuid; v_data bytea; v_now int := extract(year from now())::int;
begin
  select id, name into v_runner, v_name from runners where code = p_code;
  if v_runner is null then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  if p_year is null or p_year not between v_now - 1 and v_now + 1 then raise exception 'año_no_valido'; end if;
  if p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png','image/webp') then raise exception 'archivo_no_valido'; end if;
  if p_b64 is null or length(p_b64) > 7000000 then raise exception 'archivo_demasiado_grande'; end if;
  v_data := decode(p_b64, 'base64');
  if length(v_data) = 0 or length(v_data) > 5000000 then raise exception 'archivo_demasiado_grande'; end if;
  delete from runner_documents where runner_id = v_runner and title = 'Contrato firmado' and year = p_year;   -- solo el de esa temporada
  insert into runner_documents (runner_id, year, title, filename, mime, size, data)
  values (v_runner, p_year, 'Contrato firmado', left(coalesce(nullif(btrim(p_filename), ''), 'contrato-firmado'), 200), p_mime, length(v_data), v_data)
  returning id into v_id;
  perform public.log_change(v_name, 'runner', v_runner, 'contrato_firmado_doc', 'colgó su contrato firmado');
  return v_id;
end $$;
revoke all on function public.runner_upload_contract(text, int, text, text, text) from public;
grant execute on function public.runner_upload_contract(text, int, text, text, text) to anon, authenticated;
