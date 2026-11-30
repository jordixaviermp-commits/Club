-- Foto de una aparición en medios (una captura de la noticia, con poca calidad): sale en la memoria como prueba. UN solo trozo; se puede repetir.
-- La foto va en una tabla aparte (como las de las crónicas) para no cargarla con la lista; la fila de la aparición solo guarda si la tiene.
alter table public.media_mentions add column if not exists has_photo boolean not null default false;
create table if not exists public.media_photos (
  mention_id uuid primary key references public.media_mentions(id) on delete cascade,
  data text not null check (data like 'data:image/jpeg;base64,%' and length(data) <= 400000),
  created_at timestamptz not null default now()
);
alter table public.media_photos enable row level security;
drop policy if exists admin_all on public.media_photos;
create policy admin_all on public.media_photos for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.media_photos from anon, public;
grant select, insert, update, delete on public.media_photos to authenticated;
