-- Las crónicas se publican solas en Instagram: cuando la dirección la guarda como «lista», una tarea automática de Claude
-- (scripts/instagram_cronicas.py) la publica en el Instagram del club (carrusel: fotos + cierre de patrocinadores, con el texto
-- final y las etiquetas), y la marca como publicada con el enlace del post. Las fotos se borran al publicarla, como a mano.
-- Las funciones solo las puede llamar quien lleve la cabecera secreta x-ig-token (la misma que usa la captura de estadísticas).
-- DOS trozos cortos (se pueden repetir). Pégalos EN ORDEN.

-- ===== TROZO 1: columnas y vuelta a intentar tras un error =====
alter table public.chronicle_posts add column if not exists ig_state text;
alter table public.chronicle_posts drop constraint if exists chronicle_posts_ig_state_check;
alter table public.chronicle_posts add constraint chronicle_posts_ig_state_check check (ig_state is null or ig_state in ('publicando', 'error'));
alter table public.chronicle_posts add column if not exists ig_error text check (ig_error is null or length(ig_error) <= 500);
alter table public.chronicle_posts add column if not exists ig_media text check (ig_media is null or length(ig_media) <= 64);

-- Si la publicación automática falló y la dirección vuelve a guardar la crónica (p. ej. tras corregir el texto), se reintenta.
create or replace function public.trg_chronicle_ig_retry() returns trigger language plpgsql as $$
begin
  if old.ig_state = 'error' and new.ig_state is not distinct from old.ig_state and new.status = 'lista' then
    new.ig_state := null; new.ig_error := null;
  end if;
  return new;
end $$;
drop trigger if exists chronicle_ig_retry on public.chronicle_posts;
create trigger chronicle_ig_retry before update on public.chronicle_posts for each row execute function public.trg_chronicle_ig_retry();

-- ===== TROZO 2: lo que usa la tarea automática =====
create or replace function public.ig_token_ok() returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_tok text;
begin
  begin v_tok := coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-ig-token', '');
  exception when others then v_tok := ''; end;
  return v_tok <> '' and exists (select 1 from ig_secret where token = v_tok);
end $$;
revoke all on function public.ig_token_ok() from public, anon, authenticated;

-- Crónicas listas para publicar (con sus fotos y las etiquetas de patrocinadores)
create or replace function public.ig_cronicas_listas() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.ig_token_ok() then raise exception 'token_no_valido' using errcode = '42501'; end if;
  return jsonb_build_object(
    'tags', coalesce((select value -> 'handles' from settings where key = 'sponsors'), '[]'::jsonb),
    'cronicas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'key', p.race_key, 'carrera', p.race_name, 'fecha', p.race_date, 'texto', p.final_text,
                     'fotos', coalesce((select jsonb_agg(f.data order by f.ord) from chronicle_photos f where f.post_id = p.id), '[]'::jsonb)) order by p.updated_at)
       from chronicle_posts p
      where p.status = 'lista' and p.ig_state is null and coalesce(trim(p.final_text), '') <> ''), '[]'::jsonb));
end $$;
revoke all on function public.ig_cronicas_listas() from public;
grant execute on function public.ig_cronicas_listas() to anon, authenticated;

-- Cambia el estado: 'publicando' (la reserva, para no publicarla dos veces), 'publicada' (con enlace) o 'error' (con motivo).
-- Devuelve true si el cambio se hizo.
create or replace function public.ig_cronica_estado(p_id uuid, p_estado text, p_media text default null, p_url text default null, p_error text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.ig_token_ok() then raise exception 'token_no_valido' using errcode = '42501'; end if;
  if p_estado = 'publicando' then
    update chronicle_posts set ig_state = 'publicando', ig_error = null where id = p_id and status = 'lista' and ig_state is null;
  elsif p_estado = 'publicada' then
    update chronicle_posts set status = 'publicada', ig_state = null, ig_error = null, ig_media = left(p_media, 64),
           post_url = case when p_url ~* '^https://' then left(p_url, 500) else post_url end, updated_at = now()
     where id = p_id and ig_state = 'publicando';
    get diagnostics n = row_count;
    if n > 0 then
      delete from chronicle_photos where post_id = p_id;
      update chronicle_posts set photos = 0 where id = p_id;
    end if;
    return n > 0;
  elsif p_estado = 'error' then
    update chronicle_posts set ig_state = 'error', ig_error = left(coalesce(p_error, 'error desconocido'), 500) where id = p_id and ig_state = 'publicando';
  else
    raise exception 'estado_no_valido';
  end if;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.ig_cronica_estado(uuid, text, text, text, text) from public;
grant execute on function public.ig_cronica_estado(uuid, text, text, text, text) to anon, authenticated;
