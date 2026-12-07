-- Revisión médica de cada corredor: año en que la hizo (vale ese año y el siguiente).
alter table public.runners add column if not exists medical_year int check (medical_year is null or medical_year between 2000 and 2100);

-- El corredor ve su propio año en «Contrato › Revisión médica» (runner_view lo devuelve dentro de «me»).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.runner_view(text)'::regprocedure);
  if d not like '%medical_year%' then
    d := replace(d, '''category'', me.category),', '''category'', me.category, ''medical_year'', me.medical_year),');
    execute d;
  end if;
end $$;
