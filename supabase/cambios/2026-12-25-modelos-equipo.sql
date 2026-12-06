-- Ropa de equipo: modelo de cada prenda (sale bajo el nombre en Mi ropa y en el resumen de Mi temporada).
-- Solo rellena los que aún no tienen texto, así no pisa lo que se haya escrito a mano en el catálogo.
update public.clothing_items set info = 'Modelo Carrera' where line = 'equipo' and name = 'Maillot' and info is null;
update public.clothing_items set info = 'Modelo Absolute' where line = 'equipo' and name = 'Culotte' and info is null;
update public.clothing_items set info = 'Modelo Vortex' where line = 'equipo' and name = 'Calcetines aero (par)' and info is null;
