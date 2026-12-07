-- Ropa de equipo: lo que incluye el contrato no es gratis: va dentro de la aportación al firmar (licencia y equipaciones).
update public.clothing_lines set info = 'Lo que incluye tu contrato va dentro de tu aportación; los extras se pagan aparte.'
 where line = 'equipo' and info = 'Lo que incluye tu contrato no se paga; solo los extras.';
