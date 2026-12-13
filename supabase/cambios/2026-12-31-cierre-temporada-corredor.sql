-- «Mi temporada»: el corredor ve el cierre de cuentas de cada temporada cerrada a mano (p. ej. 2026), también al año siguiente.
-- UN trozo (se puede repetir): añade a runner_view el campo «closings» = {"2026": {carreras, saldo, contrato, ropa, total}}, solo lo suyo.
-- Necesita antes 2026-12-30-cierre-bonos-2026.sql.
do $do$
declare d text;
begin
  d := pg_get_functiondef('public.runner_view(text)'::regprocedure);
  if position('''closings''' in d) > 0 then return; end if;
  if position('from settings where key = ''bonus_cierre''),' in d) = 0 then raise exception 'falta antes 2026-12-30-cierre-bonos-2026.sql'; end if;
  d := replace(d, 'from settings where key = ''bonus_cierre''),', 'from settings where key = ''bonus_cierre''),
    ''closings'', (select jsonb_object_agg(e.key, e.value -> me.id::text) from settings s, jsonb_each(s.value) e
                  where s.key = ''bonus_cierre'' and e.value ? me.id::text),');
  execute d;
end $do$;
