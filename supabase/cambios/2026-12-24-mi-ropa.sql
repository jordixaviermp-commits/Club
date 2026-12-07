-- Mi ropa: pedidos de ropa de club (verano, invierno y ropa de calle) y de ropa de equipo (maillot, culotte…) dentro de la app.
-- Sustituye al formulario de Google. Cada corredor pide desde «Contrato › Mi ropa» con su enlace personal; la dirección ve la hoja
-- con lo que ha pedido cada uno, los totales por prenda y talla y lo cobrado (y la descarga en PDF y Excel).
-- En la ropa de equipo, lo que incluye el contrato (nuevo / renovación / sin licencia) no se cobra: solo los extras.
-- Son TRES trozos cortos (para pegarlos desde el móvil): ejecútalos uno a uno, en este orden; cada uno se puede repetir.

-- ===== TROZO 1: tablas y prendas de partida =====
create table if not exists public.clothing_lines (
  line       text primary key check (line in ('verano', 'invierno', 'calle', 'equipo')),   -- verano, invierno y calle son la ropa de club
  title      text not null check (length(btrim(title)) between 1 and 80),
  campaign   text not null check (length(btrim(campaign)) between 1 and 40),   -- «2027»: al cambiarlo empieza un pedido nuevo (los anteriores se guardan)
  is_open    boolean not null default true,
  deadline   date,
  info       text check (info is null or length(info) <= 500),
  updated_at timestamptz not null default now()
);
create table if not exists public.clothing_items (
  id                uuid primary key default gen_random_uuid(),
  line              text not null references public.clothing_lines(line),
  name              text not null check (length(btrim(name)) between 1 and 80),
  ref               text check (ref is null or length(ref) <= 40),
  price             numeric(8,2) not null default 0 check (price between 0 and 10000),
  old_price         numeric(8,2) check (old_price is null or old_price between 0 and 10000),
  sizes             text[] not null default array['XS','S','M','L','XL','XXL','3XL'] check (cardinality(sizes) between 1 and 20),
  incl_nuevo        int not null default 0 check (incl_nuevo between 0 and 5),          -- unidades que incluye cada tipo de contrato (solo equipo)
  incl_renovacion   int not null default 0 check (incl_renovacion between 0 and 5),
  incl_sin_licencia int not null default 0 check (incl_sin_licencia between 0 and 5),
  max_extra         int not null default 10 check (max_extra between 0 and 20),
  kit_col           text check (kit_col is null or kit_col in ('kit_jersey', 'kit_bibs', 'kit_socks')),   -- la talla pedida se copia a la ficha del corredor
  info              text check (info is null or length(info) <= 120),   -- «Regular fit · -2 a 12 ºC»
  sort              int not null default 0,
  active            boolean not null default true,
  created_at        timestamptz not null default now()
);
create table if not exists public.clothing_orders (
  id         uuid primary key default gen_random_uuid(),
  runner_id  uuid not null references public.runners(id) on delete cascade,
  line       text not null references public.clothing_lines(line),
  campaign   text not null,
  note       text check (note is null or length(note) <= 300),
  paid       boolean not null default false,
  paid_on    date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (runner_id, line, campaign)
);
create table if not exists public.clothing_order_lines (
  order_id   uuid not null references public.clothing_orders(id) on delete cascade,
  item_id    uuid not null references public.clothing_items(id),   -- una prenda ya pedida no se borra: se desactiva
  size       text not null check (length(size) between 1 and 20),
  qty        int not null check (qty between 1 and 20),
  included   boolean not null default false,                        -- true = la incluye el contrato (no se cobra)
  unit_price numeric(8,2) not null check (unit_price >= 0),         -- precio en el momento del pedido
  primary key (order_id, item_id, size, included)
);
alter table public.clothing_lines enable row level security;
alter table public.clothing_items enable row level security;
alter table public.clothing_orders enable row level security;
alter table public.clothing_order_lines enable row level security;
do $$
declare t text;
begin
  foreach t in array array['clothing_lines', 'clothing_items', 'clothing_orders', 'clothing_order_lines'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
revoke all on public.clothing_lines, public.clothing_items, public.clothing_orders, public.clothing_order_lines from anon, public;
grant select, insert, update, delete on public.clothing_lines, public.clothing_items, public.clothing_orders, public.clothing_order_lines to authenticated;

insert into public.clothing_lines (line, title, campaign, is_open, info) values
  ('verano', 'Ropa de verano', '2027', false, 'Maillots, culottes, guantes, gorras y más ropa de verano del club. Precio de socio (tarifa 2026). También tallas de niño.'),
  ('invierno', 'Ropa de invierno', '2026-27', false, 'Chaquetas, maillot y culotte largos y guantes de invierno del club. Precio de socio.'),
  ('calle', 'Ropa de calle', '2026-27', true, 'Pantalón, chaqueta, bermuda y anorak del club a precio de corredor.'),
  ('equipo', 'Ropa de equipo', '2027', true, 'Lo que incluye tu contrato no se paga; solo los extras.')
on conflict (line) do nothing;
insert into public.clothing_items (line, name, ref, price, old_price, sort)
select * from (values
  ('calle', 'Pantalón largo Nilo marino', '100165.300', 15.00, 27.00, 1),
  ('calle', 'Chaqueta Winner marino-blanco', '103816.332', 15.00, 25.00, 2),
  ('calle', 'Bermuda Open III marino', '102252.331', 10.00, 20.00, 3),
  ('calle', 'Anorak Urban V marino', '103798.331', 35.00, 63.00, 4)) v(line, name, ref, price, old_price, sort)
where not exists (select 1 from public.clothing_items where line = 'calle');
insert into public.clothing_items (line, name, price, sizes, info, sort)
select * from (values
  ('verano', 'Maillot Rocket', 35.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL'], 'Regular fit · 20 a 35 ºC', 1),
  ('verano', 'Maillot CX Pro 4.0', 35.00, array['3XS','2XS','XS','S','M','L','XL','2XL','3XL','4XL'], 'Perfect fit · 22 a 35 ºC', 2),
  ('verano', 'Maillot Carrera 3.0', 40.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL'], 'Ultra fit · 25 a 38 ºC', 3),
  ('verano', 'Maillot manga larga Vanquish', 40.00, array['3XS','2XS','XS','S','M','L','XL','2XL','3XL','4XL'], 'Perfect fit · 15 a 23 ºC', 4),
  ('verano', 'Maillot manga larga Hyder', 50.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL'], 'Perfect fit · 8 a 16 ºC', 5),
  ('verano', 'Chaleco Plus 2.0', 30.00, array['2XS','XS','S','M','L','XL','2XL'], 'Perfect fit · 10 a 18 ºC', 6),
  ('verano', 'Cortavientos/lluvia ligera Selkie', 55.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL'], 'Regular fit · 8 a 16 ºC', 7),
  ('verano', 'Culotte Absolute K10', 50.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL'], '17 a 35 ºC', 8),
  ('verano', 'Camiseta interior sin mangas Second Skin', 20.00, array['2XS','XS','S','M','L','XL','2XL'], '15 a 30 ºC', 9),
  ('verano', 'Guantes verano Viper', 20.00, array['XS','S','M','L','XL','2XL'], '15 a 35 ºC', 10),
  ('verano', 'Guante entretiempo Eagle 2.0', 15.00, array['XS','S','M','L','XL','2XL'], '12 a 27 ºC', 11),
  ('verano', 'Rodilleras térmicas Kaba', 15.00, array['2XS','XS','S','M','L','XL','2XL'], '8 a 18 ºC', 12),
  ('verano', 'Pernera térmica Kaba', 20.00, array['2XS','XS','S','M','L','XL','2XL'], '8 a 18 ºC', 13),
  ('verano', 'Manguitos Natsu (ligero verano)', 15.00, array['2XS','XS','S','M','L','XL','2XL'], '15 a 25 ºC', 14),
  ('verano', 'Calcetín Climb (18 cm)', 8.00, array['XS','S-M','L-XL'], '20 a 38 ºC', 15),
  ('verano', 'Gorra Vintage', 12.00, array['Única'], null, 16),
  ('verano', 'Gorra Trucker 3.0', 15.00, array['Única'], null, 17),
  ('verano', 'Camiseta Essential manga corta', 15.00, array['XS','S','M','L','XL','2XL'], null, 18),
  ('verano', 'Maillot Rocket (niño)', 25.00, array['2 años','4 años','6 años','8 años','10 años','12 años','14 años','16 años'], 'Regular fit · 20 a 35 ºC', 19),
  ('verano', 'Culotte corto Avant con tirantes (niño)', 30.00, array['4 años','6 años','8 años','10 años','12 años','14 años','16 años'], '15 a 35 ºC', 20)) v(line, name, price, sizes, info, sort)
where not exists (select 1 from public.clothing_items where line = 'verano');
insert into public.clothing_items (line, name, price, sizes, info, sort)
select * from (values
  ('invierno', 'Chaqueta Artic', 65.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL'], 'Regular fit · -2 a 12 ºC', 1),
  ('invierno', 'Chaqueta Skimo', 80.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL'], 'Perfect fit · 0 a 12 ºC', 2),
  ('invierno', 'Maillot largo Hyder', 50.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL'], 'Perfect fit · 8 a 16 ºC', 3),
  ('invierno', 'Chaqueta contra lluvia ligera Selkie', 60.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL'], 'Regular fit · 8 a 16 ºC', 4),
  ('invierno', 'Culotte largo Absolute', 65.00, array['2XS','XS','S','M','L','XL','2XL','3XL','4XL'], '0 a 15 ºC', 5),
  ('invierno', 'Guante invierno Grizzly', 25.00, array['2XS','XS','S','M','L','XL','2XL'], '5 a 12 ºC', 6)) v(line, name, price, sizes, info, sort)
where not exists (select 1 from public.clothing_items where line = 'invierno');
insert into public.clothing_items (line, name, price, sizes, incl_nuevo, incl_renovacion, incl_sin_licencia, max_extra, kit_col, sort)
select * from (values
  ('equipo', 'Maillot', 25.00, array['XS','S','M','L','XL','XXL','3XL'], 2, 1, 0, 3, 'kit_jersey', 1),
  ('equipo', 'Culotte', 40.00, array['XS','S','M','L','XL','XXL','3XL'], 2, 1, 0, 3, 'kit_bibs', 2),
  ('equipo', 'Manga larga Hyder', 45.00, array['XS','S','M','L','XL','XXL','3XL'], 1, 0, 0, 3, null, 3),
  ('equipo', 'Calcetines aero (par)', 15.00, array['XS','S','M','L','XL','XXL'], 1, 1, 0, 3, 'kit_socks', 4),
  ('equipo', 'Camiseta del sponsor', 0.00, array['XS','S','M','L','XL','XXL'], 1, 1, 1, 0, null, 5)) v(line, name, price, sizes, incl_nuevo, incl_renovacion, incl_sin_licencia, max_extra, kit_col, sort)
where not exists (select 1 from public.clothing_items where line = 'equipo');

-- ===== TROZO 2: lo que ve el corredor =====
create or replace function public.clothing_allowance(i public.clothing_items, p_contract text)
returns int language sql immutable as $$
  select case p_contract when 'nuevo' then i.incl_nuevo when 'renovacion' then i.incl_renovacion
                         when 'renovacion_sin_licencia' then i.incl_sin_licencia else 0 end
$$;

create or replace function public.runner_clothing(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r runners;
begin
  select * into r from runners where code = p_code;
  if not found then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  return jsonb_build_object(
    'contract', r.contract,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line', l.line, 'title', l.title, 'campaign', l.campaign, 'is_open', l.is_open and (l.deadline is null or l.deadline >= current_date),
                 'deadline', l.deadline, 'info', l.info) order by l.line) from clothing_lines l), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'line', i.line, 'name', i.name, 'ref', i.ref, 'price', i.price, 'old_price', i.old_price, 'sizes', to_jsonb(i.sizes),
                 'included', public.clothing_allowance(i, r.contract), 'max_extra', i.max_extra, 'kit_col', i.kit_col, 'info', i.info, 'active', i.active) order by i.line, i.sort, i.name)
               from clothing_items i
              where i.active or exists (select 1 from clothing_order_lines ol join clothing_orders o on o.id = ol.order_id
                                         join clothing_lines l on l.line = o.line and l.campaign = o.campaign
                                        where ol.item_id = i.id and o.runner_id = r.id)), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('line', o.line, 'campaign', o.campaign, 'note', o.note, 'paid', o.paid, 'updated_at', o.updated_at,
                 'lines', coalesce((select jsonb_agg(jsonb_build_object('item', ol.item_id, 'size', ol.size, 'qty', ol.qty, 'included', ol.included, 'unit_price', ol.unit_price))
                                      from clothing_order_lines ol where ol.order_id = o.id), '[]'::jsonb)))
               from clothing_orders o join clothing_lines l on l.line = o.line and l.campaign = o.campaign
              where o.runner_id = r.id), '[]'::jsonb));
end $$;
grant execute on function public.runner_clothing(text) to anon, authenticated;

-- ===== TROZO 3: hacer, cambiar o anular mi pedido =====
-- p_lines: [{item, size, qty, included}]. Lista vacía = anular el pedido.
create or replace function public.runner_clothing_save(p_code text, p_line text, p_lines jsonb, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r runners; l clothing_lines; o_id uuid; x record; it clothing_items; n int;
begin
  select * into r from runners where code = p_code;
  if not found then raise exception 'enlace_no_valido' using errcode = '28000'; end if;
  select * into l from clothing_lines where line = p_line;
  if not found then raise exception 'datos_no_validos'; end if;
  if not l.is_open or (l.deadline is not null and l.deadline < current_date) then raise exception 'pedido_cerrado'; end if;
  if exists (select 1 from clothing_orders where runner_id = r.id and line = p_line and campaign = l.campaign and paid) then raise exception 'pedido_pagado'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 60 then raise exception 'datos_no_validos'; end if;

  create temp table if not exists _cl (item uuid, size text, qty int, included boolean) on commit drop;
  delete from _cl where true;   -- la base rechaza un DELETE sin WHERE (pg-safeupdate)
  insert into _cl select x2.item, btrim(x2.size), x2.qty, coalesce(x2.included, false)
    from jsonb_to_recordset(p_lines) as x2(item uuid, size text, qty int, included boolean);
  if exists (select 1 from _cl where item is null or size is null or qty is null or qty < 1 or qty > 20) then raise exception 'datos_no_validos'; end if;

  if not exists (select 1 from _cl) then   -- anular
    delete from clothing_orders where runner_id = r.id and line = p_line and campaign = l.campaign;
    return;
  end if;
  for x in select item, sum(qty) filter (where included) as inc, sum(qty) filter (where not included) as ext from _cl group by item loop
    select * into it from clothing_items where id = x.item;
    if not found or it.line <> p_line or not it.active then raise exception 'prenda_no_valida'; end if;
    if coalesce(x.inc, 0) > public.clothing_allowance(it, r.contract) then raise exception 'incluidas_de_mas'; end if;
    if coalesce(x.ext, 0) > it.max_extra then raise exception 'demasiadas_unidades'; end if;
  end loop;
  select count(*) into n from _cl c join clothing_items i on i.id = c.item where not (c.size = any(i.sizes));
  if n > 0 then raise exception 'talla_no_valida'; end if;

  insert into clothing_orders (runner_id, line, campaign, note)
  values (r.id, p_line, l.campaign, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
  on conflict (runner_id, line, campaign) do update set note = excluded.note, updated_at = now()
  returning id into o_id;
  delete from clothing_order_lines where order_id = o_id;
  insert into clothing_order_lines (order_id, item_id, size, qty, included, unit_price)
  select o_id, c.item, c.size, sum(c.qty), c.included, case when c.included then 0 else i.price end
    from _cl c join clothing_items i on i.id = c.item group by c.item, c.size, c.included, i.price;

  -- la talla pedida pasa a la ficha del corredor (Maillot / Culot / Calcetines)
  update runners set
    kit_jersey = coalesce((select c.size from _cl c join clothing_items i on i.id = c.item where i.kit_col = 'kit_jersey' order by c.included desc limit 1), kit_jersey),
    kit_bibs   = coalesce((select c.size from _cl c join clothing_items i on i.id = c.item where i.kit_col = 'kit_bibs' order by c.included desc limit 1), kit_bibs),
    kit_socks  = coalesce((select c.size from _cl c join clothing_items i on i.id = c.item where i.kit_col = 'kit_socks' order by c.included desc limit 1), kit_socks)
  where id = r.id;
end $$;
grant execute on function public.runner_clothing_save(text, text, jsonb, text) to anon, authenticated;
