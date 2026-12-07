-- Arreglo: enviar un pedido de ropa fallaba con «DELETE requires a WHERE clause» (la base rechaza un DELETE sin WHERE).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.runner_clothing_save(text,text,jsonb,text)'::regprocedure);
  if d like '%  delete from _cl;%' then
    execute replace(d, '  delete from _cl;', '  delete from _cl where true;');
  end if;
end $$;
