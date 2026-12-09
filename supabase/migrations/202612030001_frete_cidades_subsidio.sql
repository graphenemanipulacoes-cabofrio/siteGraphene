-- Frete por cidade regional (13 localidades atendidas pela Graphène) + subsídio
-- proporcional para o restante do Brasil (5% do valor dos produtos descontado do frete).
-- Regras alinhadas com o proprietário (Rodrigo, 01/12/2026):
--   - Cabo Frio (1º distrito): taxa local R$ 10,00; grátis a partir de R$ 100,00
--   - Corredor até Macaé (Tamoios, Unamar, Barra de São João, Rio das Ostras, Macaé): grátis a partir de R$ 100,00
--   - Demais cidades da lista regional (Búzios, Arraial do Cabo, São Pedro da Aldeia,
--     Iguaba Grande, Araruama, Saquarema, Campos dos Goytacazes): grátis a partir de R$ 200,00
--   - Resto do Brasil: a farmácia cobre até 5% do valor dos produtos no frete; cliente paga só a diferença.
--   - Sem faixa pública comparando cidades (o cliente vê o resultado apenas para o CEP informado).
-- Todas as cidades, valores, mínimos e o percentual nacional são editáveis no painel admin > Frete e entrega.

update public.loja_config
set frete = coalesce(frete, '{}'::jsonb) || jsonb_build_object(
  'free_min', null,
  'national_subsidy_pct', 5,
  'local', jsonb_build_object(
    'label', coalesce(frete #>> '{local,label}', 'Entrega local na Região dos Lagos'),
    'ranges', '[]'::jsonb
  ),
  'cities', $c$[
    { "id": "cabo-frio", "label": "Cabo Frio", "ranges": [["28900000", "28924999"]], "price": 10.00, "free_min": 100.00, "days_min": 1, "days_max": 2, "pickup": true },
    { "id": "unamar", "label": "Unamar (Cabo Frio)", "ranges": [["28928000", "28928999"]], "price": 19.90, "free_min": 100.00, "days_min": 1, "days_max": 3, "pickup": true },
    { "id": "tamoios", "label": "Tamoios (Cabo Frio)", "ranges": [["28925000", "28927999"], ["28929000", "28929999"]], "price": 19.90, "free_min": 100.00, "days_min": 1, "days_max": 3, "pickup": true },
    { "id": "barra-de-sao-joao", "label": "Barra de São João", "ranges": [["28880000", "28889999"]], "price": 19.90, "free_min": 100.00, "days_min": 1, "days_max": 3, "pickup": false },
    { "id": "rio-das-ostras", "label": "Rio das Ostras", "ranges": [["28890000", "28899999"]], "price": 19.90, "free_min": 100.00, "days_min": 1, "days_max": 3, "pickup": false },
    { "id": "macae", "label": "Macaé", "ranges": [["27900000", "27997999"]], "price": 19.90, "free_min": 100.00, "days_min": 1, "days_max": 3, "pickup": false },
    { "id": "buzios", "label": "Búzios", "ranges": [["28950000", "28959999"]], "price": 19.90, "free_min": 200.00, "days_min": 1, "days_max": 3, "pickup": true },
    { "id": "arraial-do-cabo", "label": "Arraial do Cabo", "ranges": [["28930000", "28939999"]], "price": 19.90, "free_min": 200.00, "days_min": 1, "days_max": 3, "pickup": true },
    { "id": "sao-pedro-da-aldeia", "label": "São Pedro da Aldeia", "ranges": [["28940000", "28949999"]], "price": 19.90, "free_min": 200.00, "days_min": 1, "days_max": 3, "pickup": true },
    { "id": "iguaba-grande", "label": "Iguaba Grande", "ranges": [["28960000", "28969999"]], "price": 19.90, "free_min": 200.00, "days_min": 1, "days_max": 3, "pickup": false },
    { "id": "araruama", "label": "Araruama", "ranges": [["28970000", "28989999"]], "price": 19.90, "free_min": 200.00, "days_min": 1, "days_max": 3, "pickup": false },
    { "id": "saquarema", "label": "Saquarema", "ranges": [["28990000", "28999999"]], "price": 19.90, "free_min": 200.00, "days_min": 2, "days_max": 4, "pickup": false },
    { "id": "campos-dos-goytacazes", "label": "Campos dos Goytacazes", "ranges": [["28000000", "28179999"]], "price": 19.90, "free_min": 200.00, "days_min": 2, "days_max": 4, "pickup": false }
  ]$c$::jsonb
),
updated_at = now()
where id = 1;

-- Cotação de frete: usada pela loja (produto, carrinho, checkout) e pela create_checkout_order_v2.
create or replace function public.shipping_quote(p_zip text, p_subtotal numeric default 0)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_config jsonb;
  v_zip text := regexp_replace(coalesce(p_zip, ''), '\D', '', 'g');
  v_sub numeric := greatest(coalesce(p_subtotal, 0), 0);
  v_uf text;
  v_city jsonb;
  v_zone jsonb;
  v_range jsonb;
  v_free_min numeric;
  v_city_free_min numeric;
  v_subsidy_pct numeric;
  v_subsidy numeric;
  v_price numeric;
  v_discount numeric;
  v_amount numeric;
  v_free boolean;
  v_global_free boolean;
begin
  if v_zip !~ '^\d{8}$' then return jsonb_build_object('ok', false, 'error', 'invalid_zip'); end if;
  select frete into v_config from public.loja_config where id = 1;
  v_config := coalesce(v_config, '{}'::jsonb);
  v_free_min := nullif(v_config ->> 'free_min', '')::numeric;
  v_uf := public.uf_from_zip(v_zip);
  if v_uf is null then return jsonb_build_object('ok', false, 'error', 'invalid_zip'); end if;

  -- 1) Cidades com entrega regional (faixas oficiais dos Correios).
  for v_city in select value from jsonb_array_elements(coalesce(v_config -> 'cities', '[]'::jsonb)) loop
    for v_range in select value from jsonb_array_elements(coalesce(v_city -> 'ranges', '[]'::jsonb)) loop
      if v_zip between (v_range ->> 0) and (v_range ->> 1) then
        v_price := round(greatest(coalesce((v_city ->> 'price')::numeric, 0), 0), 2);
        v_city_free_min := nullif(v_city ->> 'free_min', '')::numeric;
        v_free := (v_price = 0) or (v_city_free_min is not null and v_city_free_min > 0 and v_sub >= v_city_free_min);
        v_discount := case when v_free then v_price else 0::numeric end;
        v_amount := case when v_free then 0::numeric else v_price end;
        return jsonb_build_object(
          'ok', true,
          'uf', v_uf,
          'zone', 'city:' || (v_city ->> 'id'),
          'city_id', v_city ->> 'id',
          'city_label', v_city ->> 'label',
          'local', false,
          'regional', true,
          'label', 'Entrega para ' || (v_city ->> 'label'),
          'amount', v_amount,
          'price', v_price,
          'discount', v_discount,
          'subsidy_pct', 0,
          'free', v_free,
          'free_min', null,
          'missing', null,
          'days_min', (v_city ->> 'days_min')::integer,
          'days_max', (v_city ->> 'days_max')::integer,
          'pickup_address', case when coalesce((v_city ->> 'pickup')::boolean, false) then v_config #>> '{origin,address}' else null end
        );
      end if;
    end loop;
  end loop;

  -- 2) Entrega local "a combinar" (legado, usada apenas se alguma faixa permanecer em local.ranges).
  for v_range in select value from jsonb_array_elements(coalesce(v_config #> '{local,ranges}', '[]'::jsonb)) loop
    if v_zip between (v_range ->> 0) and (v_range ->> 1) then
      return jsonb_build_object('ok', true, 'uf', v_uf, 'zone', 'local', 'local', true, 'regional', true, 'amount', 0, 'price', 0, 'discount', 0, 'subsidy_pct', 0, 'free', false,
        'label', coalesce(v_config #>> '{local,label}', 'Entrega local'), 'free_min', v_free_min,
        'pickup_address', v_config #>> '{origin,address}');
    end if;
  end loop;

  -- 3) Demais estados / cidades do Brasil: tabela por região com subsídio proporcional (padrão 5%).
  select z into v_zone from jsonb_array_elements(coalesce(v_config -> 'zones', '[]'::jsonb)) z
  where (z -> 'ufs') ? v_uf limit 1;
  if v_zone is null or coalesce((v_zone ->> 'price')::numeric, -1) < 0 then
    return jsonb_build_object('ok', false, 'error', 'unavailable', 'uf', v_uf);
  end if;

  v_price := round((v_zone ->> 'price')::numeric, 2);
  v_subsidy_pct := least(greatest(coalesce(nullif(v_config ->> 'national_subsidy_pct', '')::numeric, 0), 0), 100);
  v_global_free := v_free_min is not null and v_free_min > 0 and v_sub >= v_free_min;
  v_subsidy := case when v_subsidy_pct > 0 and v_sub > 0 then round(v_sub * v_subsidy_pct / 100.0, 2) else 0::numeric end;
  v_discount := case when v_global_free then v_price else least(v_price, v_subsidy) end;
  v_amount := round(greatest(0::numeric, v_price - v_discount), 2);
  v_free := (v_amount = 0);

  return jsonb_build_object(
    'ok', true,
    'uf', v_uf,
    'zone', v_zone ->> 'id',
    'local', false,
    'regional', false,
    'label', 'Entrega para ' || (v_zone ->> 'label'),
    'amount', v_amount,
    'price', v_price,
    'discount', v_discount,
    'subsidy_pct', v_subsidy_pct,
    'free', v_free,
    'free_min', v_free_min,
    'missing', case when v_free_min is not null and v_free_min > 0 and not v_free then round(v_free_min - v_sub, 2) else null end,
    'days_min', (v_zone ->> 'days_min')::integer,
    'days_max', (v_zone ->> 'days_max')::integer
  );
end;
$$;

revoke all on function public.shipping_quote(text, numeric) from public;
grant execute on function public.shipping_quote(text, numeric) to anon, authenticated, service_role;
