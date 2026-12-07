-- Cuenta para pagar la ropa: la pone la dirección (Corredores › Ropa › «Cuenta para pagar») y se guarda en settings, clave «clothing_pay».
-- No se escribe aquí el número de cuenta: este repositorio es público.
-- runner_clothing la devuelve en «pay» al corredor (solo con su enlace personal).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.runner_clothing(text)'::regprocedure);
  if d not like '%clothing_pay%' then
    d := replace(d, '''contract'', r.contract,', '''contract'', r.contract, ''pay'', (select value from settings where key = ''clothing_pay''),');
    execute d;
  end if;
end $$;
