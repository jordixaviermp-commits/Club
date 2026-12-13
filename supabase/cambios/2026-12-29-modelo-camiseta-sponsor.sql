-- La camiseta del sponsor del pedido de equipo es el modelo Essential de Gobik.
update public.clothing_items set info = 'Essential' where line = 'equipo' and name = 'Camiseta del sponsor' and info is null;
