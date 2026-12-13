-- Cierre a mano de los bonos de una temporada (2026 se llevó fuera de la app).
-- Ajuste «bonus_cierre» = {"2026": {<runner_id>: {"carreras": N, "saldo": €}}}; saldo + = el club paga, − = paga el corredor.
-- Con el año cerrado, la app enseña esos saldos y no los recalcula con las carreras. Aquí: que cada corredor vea el suyo.
-- UN trozo (se puede repetir): añade a runner_view el campo «bonus_closed» con solo su saldo, sin tocar el resto de la función.
do $do$
declare d text;
begin
  d := pg_get_functiondef('public.runner_view(text)'::regprocedure);
  if position('bonus_closed' in d) > 0 then return; end if;
  if position('''today'', current_date,' in d) = 0 then raise exception 'runner_view no tiene la línea esperada'; end if;
  d := replace(d, '''today'', current_date,', '''today'', current_date,
    ''bonus_closed'', (select case when value ? v_year::text then coalesce(value -> v_year::text -> me.id::text, ''{"saldo": 0}''::jsonb) end
                       from settings where key = ''bonus_cierre''),');
  execute d;
end $do$;
