-- La corrección de las crónicas pasa de Sonnet 5.5 a Opus 5.5 (la crónica del equipo acaba en las redes del club):
--  · modelo claude-opus-5-5, pensamiento adaptativo (between_tools es solo de Sonnet 5.5) y esfuerzo «high» (por defecto sería «medium»);
--  · max_tokens 8000 (el pensamiento también gasta de ahí: con 2000 podía quedar sin texto) y plazo de 120 s (Opus tarda más);
--  · reintento automático con otro modelo si la respuesta es rechazada por seguridad (cabecera server-side-fallback-2026-07-01);
--  · la lista de etiquetas de reserva del texto lleva las cuentas bien escritas (@pedal_store_, @clinicafuentesyrossellomonzon);
--  · el chequeo diario de la clave (health_ai_ping) prueba el mismo modelo que las crónicas.
do $$
declare
  f regprocedure; d text; n int;
  r text[][] := array[
    array['''model'', ''claude-sonnet-5-5'', ''max_tokens'', 2000, ''thinking'', jsonb_build_object(''type'', ''between_tools''), ''output_config'', jsonb_build_object(''effort'', ''low'')',
          '''model'', ''claude-opus-5-5'', ''max_tokens'', 8000, ''thinking'', jsonb_build_object(''type'', ''adaptive''), ''output_config'', jsonb_build_object(''effort'', ''high''), ''fallbacks'', ''default'''],
    array['jsonb_build_object(''x-api-key'', k, ''anthropic-version'', ''2023-06-01'', ''content-type'', ''application/json'')',
          'jsonb_build_object(''x-api-key'', k, ''anthropic-version'', ''2023-06-01'', ''content-type'', ''application/json'', ''anthropic-beta'', ''server-side-fallback-2026-07-01'')'],
    array['timeout_milliseconds => 60000', 'timeout_milliseconds => 120000'],
    array['@pedal_strore_', '@pedal_store_'],
    array['@fuentesyrossellomonzon', '@clinicafuentesyrossellomonzon']
  ];
  i int;
begin
  select p.oid::regprocedure into f from pg_proc p where p.proname = 'chronicle_ai_queue' and p.pronamespace = 'public'::regnamespace;
  d := pg_get_functiondef(f);
  if d like '%claude-opus-5-5%' then return; end if;   -- ya aplicado
  for i in 1..array_length(r, 1) loop
    n := (length(d) - length(replace(d, r[i][1], ''))) / length(r[i][1]);
    if n <> 1 then raise exception 'la pieza % aparece % veces (debe ser 1)', i, n; end if;
    d := replace(d, r[i][1], r[i][2]);
  end loop;
  execute d;
  select p.oid::regprocedure into f from pg_proc p where p.proname = 'health_ai_ping' and p.pronamespace = 'public'::regnamespace;
  d := pg_get_functiondef(f);
  execute replace(d, '''model'', ''claude-sonnet-5-5''', '''model'', ''claude-opus-5-5''');
end $$;
