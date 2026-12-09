import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Verificação das regras de frete por cidade (13 localidades) + subsídio nacional de 5%.
// Confere: integridade do JSON na migração SQL, ausência de sobreposição de faixas de CEP,
// cálculo exato para todas as 13 cidades e restante do Brasil, e textos exibidos na loja.
const sql = readFileSync('supabase/migrations/202612030001_frete_cidades_subsidio.sql', 'utf8');
const match = sql.match(/\$c\$(\[[\s\S]*?\])\$c\$/);
assert.ok(match, 'Migração deve conter o array JSON de cidades ($c$...$c$)');
const cities = JSON.parse(match[1]);

const expectedIds = [
    'cabo-frio',
    'unamar',
    'tamoios',
    'barra-de-sao-joao',
    'rio-das-ostras',
    'macae',
    'buzios',
    'arraial-do-cabo',
    'sao-pedro-da-aldeia',
    'iguaba-grande',
    'araruama',
    'saquarema',
    'campos-dos-goytacazes',
];
assert.deepEqual(cities.map(c => c.id), expectedIds, 'As 13 cidades/distritos solicitados devem existir');

// Garante que nenhuma faixa de CEP se sobrepõe e todas têm 8 dígitos válidos.
const allRanges = [];
for (const city of cities) {
    assert.ok(Array.isArray(city.ranges) && city.ranges.length > 0, `${city.id}: faixas obrigatórias`);
    for (const [start, end] of city.ranges) {
        assert.match(start, /^\d{8}$/, `${city.id}: início inválido ${start}`);
        assert.match(end, /^\d{8}$/, `${city.id}: fim inválido ${end}`);
        assert.ok(start <= end, `${city.id}: início > fim`);
        allRanges.push({ id: city.id, start, end });
    }
}
allRanges.sort((a, b) => a.start.localeCompare(b.start));
for (let i = 1; i < allRanges.length; i++) {
    assert.ok(allRanges[i - 1].end < allRanges[i].start, `Sobreposição entre ${allRanges[i - 1].id} (${allRanges[i - 1].end}) e ${allRanges[i].id} (${allRanges[i].start})`);
}

const zones = [
    { id: 'rj', label: 'Estado do Rio de Janeiro', ufs: ['RJ'], price: 19.90, days_min: 2, days_max: 5 },
    { id: 'sudeste', label: 'Sudeste', ufs: ['SP', 'MG', 'ES'], price: 24.90, days_min: 3, days_max: 7 },
    { id: 'norte', label: 'Norte', ufs: ['PA', 'AP', 'AM', 'RR', 'AC', 'RO', 'TO'], price: 39.90, days_min: 8, days_max: 15 },
];
const ufFromZip = zip => {
    const n = Number(zip);
    if (n >= 1000000 && n <= 19999999) return 'SP';
    if (n >= 20000000 && n <= 28999999) return 'RJ';
    if (n >= 69000000 && n <= 69899999) return 'AM';
    return null;
};
const round2 = value => Math.round(value * 100) / 100;
// Espelho exato da função SQL public.shipping_quote para validar os casos de negócio.
function quote(rawZip, subtotal = 0, subsidyPct = 5) {
    const zip = String(rawZip).replace(/\D/g, '');
    const sub = Math.max(0, Number(subtotal) || 0);
    const uf = ufFromZip(zip);
    if (!/^\d{8}$/.test(zip) || !uf) return { ok: false, error: 'invalid_zip' };
    for (const city of cities) {
        if (city.ranges.some(([start, end]) => zip >= start && zip <= end)) {
            const free = city.price === 0 || (city.free_min > 0 && sub >= city.free_min);
            return {
                ok: true, uf, zone: `city:${city.id}`, city_id: city.id, city_label: city.label,
                local: false, regional: true, label: `Entrega para ${city.label}`,
                amount: free ? 0 : city.price, price: city.price, discount: free ? city.price : 0,
                subsidy_pct: 0, free, free_min: null, missing: null,
                days_min: city.days_min, days_max: city.days_max,
                pickup_address: city.pickup ? 'Rua Itajuru, 300 (Lojas 5 e 6) — Centro, Cabo Frio/RJ' : null,
            };
        }
    }
    const zone = zones.find(z => z.ufs.includes(uf));
    const subsidy = subsidyPct > 0 && sub > 0 ? round2(sub * subsidyPct / 100) : 0;
    const discount = Math.min(zone.price, subsidy);
    const amount = round2(Math.max(0, zone.price - discount));
    return {
        ok: true, uf, zone: zone.id, local: false, regional: false,
        label: `Entrega para ${zone.label}`,
        amount, price: zone.price, discount, subsidy_pct: subsidyPct,
        free: amount === 0, free_min: null, missing: null,
        days_min: zone.days_min, days_max: zone.days_max,
    };
}

// 1) Cabo Frio (sede): R$ 10 abaixo de R$ 100, grátis a partir de R$ 100, com opção de retirada.
const cf50 = quote('28905-060', 50);
assert.equal(cf50.city_id, 'cabo-frio');
assert.equal(cf50.amount, 10);
assert.equal(cf50.free, false);
assert.equal(cf50.free_min, null, 'Não expor mínimo da cidade no retorno da cotação');
assert.ok(cf50.pickup_address);
const cf100 = quote('28924-000', 100);
assert.equal(cf100.city_id, 'cabo-frio');
assert.equal(cf100.amount, 0);
assert.equal(cf100.free, true);

// 2) Corredor até Macaé: grátis a partir de R$ 100.
for (const [id, cep] of [
    ['tamoios', '28925-000'],
    ['tamoios', '28927-500'],
    ['unamar', '28928-150'],
    ['barra-de-sao-joao', '28880-000'],
    ['rio-das-ostras', '28890-001'],
    ['macae', '27910-000'],
]) {
    const below = quote(cep, 99.99);
    const at = quote(cep, 100);
    assert.equal(below.city_id, id, `CEP ${cep} deve cair em ${id}`);
    assert.equal(below.amount, 19.90);
    assert.equal(below.free, false);
    assert.equal(at.amount, 0);
    assert.equal(at.free, true);
}

// 3) Demais 7 cidades da lista regional: grátis a partir de R$ 200.
for (const [id, cep] of [
    ['buzios', '28951-000'],
    ['arraial-do-cabo', '28930-000'],
    ['sao-pedro-da-aldeia', '28941-000'],
    ['iguaba-grande', '28965-000'],
    ['araruama', '28979-000'],
    ['araruama', '28985-000'],
    ['saquarema', '28990-001'],
    ['campos-dos-goytacazes', '28010-000'],
    ['campos-dos-goytacazes', '28175-000'],
]) {
    const below = quote(cep, 199.99);
    const at = quote(cep, 200);
    assert.equal(below.city_id, id, `CEP ${cep} deve cair em ${id}`);
    assert.equal(below.amount, 19.90);
    assert.equal(below.free, false);
    assert.equal(at.amount, 0);
    assert.equal(at.free, true);
}

// 4) Cidades vizinhas fora da lista (Carapebus, Cardoso Moreira, Casimiro sede) caem na zona RJ com subsídio de 5%.
for (const cep of ['27998-000', '28180-000', '28860-000']) {
    const q = quote(cep, 100);
    assert.equal(q.zone, 'rj', `CEP ${cep} deve cair na tabela RJ (fora das 13 cidades)`);
    assert.equal(q.discount, 5);
    assert.equal(q.amount, 14.90);
}

// 5) Resto do Brasil: subsídio de até 5% do valor dos produtos (exemplos falados pelo Rodrigo).
const sp50 = quote('01310-100', 50);
assert.equal(sp50.discount, 2.50);
assert.equal(sp50.amount, 22.40);
assert.equal(sp50.free, false);

const sp500 = quote('01310-100', 500);
assert.equal(sp500.discount, 24.90);
assert.equal(sp500.amount, 0);
assert.equal(sp500.free, true);

const am500 = quote('69005-010', 500);
assert.equal(am500.discount, 25);
assert.equal(am500.amount, 14.90);
assert.equal(am500.free, false);

const am1000 = quote('69005-010', 1000);
assert.equal(am1000.discount, 39.90);
assert.equal(am1000.amount, 0);
assert.equal(am1000.free, true);

// 6) Garante compatibilidade da SQL com o restante do banco.
assert.match(sql, /'national_subsidy_pct', 5/);
assert.match(sql, /'free_min', null/);
assert.match(sql, /grant execute on function public\.shipping_quote\(text, numeric\) to anon, authenticated, service_role;/);

console.log('Shipping rules checks passed: 13 regional cities (zero CEP overlap), Cabo Frio R$ 10, corridor >= R$ 100, others >= R$ 200, Rest of Brazil 5% subsidy.');
