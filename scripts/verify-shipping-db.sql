-- Teste transacional das regras de frete (13 cidades + subsídio de 5% no restante do Brasil).
-- Executar no SQL Editor do Supabase após aplicar 202612030001_frete_cidades_subsidio.sql.
-- Nada é gravado: tudo termina em ROLLBACK.
begin;

do $$
declare
  q jsonb;
begin
  -- 1) Cabo Frio: R$ 10 abaixo de R$ 100; grátis a partir de R$ 100.
  q := public.shipping_quote('28905060', 50);
  if not (q ->> 'ok')::boolean or q ->> 'city_id' <> 'cabo-frio' or (q ->> 'amount')::numeric <> 10.00 or (q ->> 'free')::boolean then
    raise exception 'Falha Cabo Frio 50: %', q;
  end if;
  q := public.shipping_quote('28924000', 100);
  if q ->> 'city_id' <> 'cabo-frio' or (q ->> 'amount')::numeric <> 0 or not (q ->> 'free')::boolean then
    raise exception 'Falha Cabo Frio 100: %', q;
  end if;

  -- 2) Corredor até Macaé (Unamar, Tamoios, Barra de São João, Rio das Ostras, Macaé): grátis >= R$ 100.
  q := public.shipping_quote('28928150', 99);
  if q ->> 'city_id' <> 'unamar' or (q ->> 'amount')::numeric <> 19.90 then raise exception 'Falha Unamar 99: %', q; end if;
  q := public.shipping_quote('28928150', 100);
  if q ->> 'city_id' <> 'unamar' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Unamar 100: %', q; end if;

  q := public.shipping_quote('28927500', 100);
  if q ->> 'city_id' <> 'tamoios' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Tamoios 100: %', q; end if;

  q := public.shipping_quote('28880000', 100);
  if q ->> 'city_id' <> 'barra-de-sao-joao' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Barra de São João 100: %', q; end if;

  q := public.shipping_quote('28890001', 100);
  if q ->> 'city_id' <> 'rio-das-ostras' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Rio das Ostras 100: %', q; end if;

  q := public.shipping_quote('27910000', 50);
  if q ->> 'city_id' <> 'macae' or (q ->> 'amount')::numeric <> 19.90 then raise exception 'Falha Macaé 50: %', q; end if;
  q := public.shipping_quote('27910000', 100);
  if q ->> 'city_id' <> 'macae' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Macaé 100: %', q; end if;

  -- 3) Demais 7 cidades (Búzios, Arraial, SPA, Iguaba, Araruama, Saquarema, Campos): grátis >= R$ 200.
  q := public.shipping_quote('28951000', 150);
  if q ->> 'city_id' <> 'buzios' or (q ->> 'amount')::numeric <> 19.90 then raise exception 'Falha Búzios 150: %', q; end if;
  q := public.shipping_quote('28951000', 200);
  if q ->> 'city_id' <> 'buzios' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Búzios 200: %', q; end if;

  q := public.shipping_quote('28985000', 200);
  if q ->> 'city_id' <> 'araruama' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Araruama (28985) 200: %', q; end if;

  q := public.shipping_quote('28990001', 200);
  if q ->> 'city_id' <> 'saquarema' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Saquarema 200: %', q; end if;

  q := public.shipping_quote('28010000', 199);
  if q ->> 'city_id' <> 'campos-dos-goytacazes' or (q ->> 'amount')::numeric <> 19.90 then raise exception 'Falha Campos 199: %', q; end if;
  q := public.shipping_quote('28010000', 200);
  if q ->> 'city_id' <> 'campos-dos-goytacazes' or (q ->> 'amount')::numeric <> 0 then raise exception 'Falha Campos 200: %', q; end if;

  -- 4) Resto do Brasil: 5% do valor dos produtos descontado do frete.
  q := public.shipping_quote('01310100', 50);
  if q ->> 'zone' <> 'sudeste' or (q ->> 'discount')::numeric <> 2.50 or (q ->> 'amount')::numeric <> 22.40 then
    raise exception 'Falha SP 50: %', q;
  end if;
  q := public.shipping_quote('01310100', 500);
  if q ->> 'zone' <> 'sudeste' or (q ->> 'amount')::numeric <> 0 or not (q ->> 'free')::boolean then
    raise exception 'Falha SP 500: %', q;
  end if;
  q := public.shipping_quote('69005010', 500);
  if q ->> 'zone' <> 'norte' or (q ->> 'discount')::numeric <> 25.00 or (q ->> 'amount')::numeric <> 14.90 then
    raise exception 'Falha AM 500: %', q;
  end if;
  q := public.shipping_quote('69005010', 1000);
  if q ->> 'zone' <> 'norte' or (q ->> 'amount')::numeric <> 0 or not (q ->> 'free')::boolean then
    raise exception 'Falha AM 1000: %', q;
  end if;

  raise notice 'OK: todas as regras de frete (13 cidades + subsídio de 5%%) passaram.';
end $$;

rollback;
