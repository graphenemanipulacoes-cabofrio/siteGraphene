// Dados da última compra no formulário de entrega. Só dados sintéticos; nada é enviado ao banco.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({
    configLoader: 'native', server: { middlewareMode: true }, cacheDir: 'node_modules/.vite-last-delivery-test', optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{ name: 'no-supabase', enforce: 'pre', transform(code, id) {
        if (id.replaceAll('\\', '/').split('?')[0].match(/\/src\/lib\/supabaseClient\.(js|ts)$/)) return { code: 'export const supabase = {};', map: null };
    } }],
});
try {
    const { deliveryFromOrder, fillEmpty, streetFrom } = await server.ssrLoadModule('/src/utils/lastDelivery.js');
    const empty = { name: '', cpf: '', phone: '', zip: '', address: '', number: '', complement: '', neighborhood: '', city: '', state: '' };
    const order = {
        customer_document: '52998224725',
        shipping_address: { name: 'Cliente Sintético', phone: '(22) 90000-0000', zip: '28900-000', address: 'Rua Exemplo, Centro — Cabo Frio/RJ', number: '10', complement: 'Casa 2', neighborhood: 'Centro', city: 'Cabo Frio', state: 'RJ', delivery: { ok: true } },
    };
    const saved = deliveryFromOrder(order);
    assert.deepEqual(saved, { name: 'Cliente Sintético', cpf: '529.982.247-25', phone: '(22) 90000-0000', zip: '28900000', address: 'Rua Exemplo', number: '10', complement: 'Casa 2', neighborhood: 'Centro', city: 'Cabo Frio', state: 'RJ' });

    // Formulário vazio: tudo preenchido, com o CEP formatado.
    const all = fillEmpty(empty, saved);
    assert.equal(all.filled, true); assert.equal(all.form.zip, '28900-000'); assert.equal(all.form.address, 'Rua Exemplo'); assert.equal(all.form.cpf, '529.982.247-25');
    // O que a pessoa já digitou nunca é trocado.
    const typed = fillEmpty({ ...empty, name: 'Outro Nome', number: '99', zip: '28900-000' }, saved);
    assert.equal(typed.form.name, 'Outro Nome'); assert.equal(typed.form.number, '99'); assert.equal(typed.form.address, 'Rua Exemplo');
    // CEP diferente no formulário (outro endereço): só nome, CPF e celular.
    const other = fillEmpty({ ...empty, zip: '01001-000' }, saved);
    assert.equal(other.form.zip, '01001-000'); assert.equal(other.form.address, ''); assert.equal(other.form.city, ''); assert.equal(other.form.phone, '(22) 90000-0000');
    // Nada a preencher: o mesmo objeto, sem nova renderização.
    const full = all.form;
    assert.equal(fillEmpty(full, saved).form, full); assert.equal(fillEmpty(full, saved).filled, false);
    assert.equal(fillEmpty(empty, null).filled, false);

    // Formatos inesperados não quebram o formulário.
    assert.equal(streetFrom({ address: 'Rua Sem Formato 123', neighborhood: 'Centro', city: 'Cabo Frio', state: 'RJ' }), '');
    assert.equal(deliveryFromOrder({ shipping_address: null }), null);
    assert.equal(deliveryFromOrder({ shipping_address: [] }), null);
    const partial = deliveryFromOrder({ customer_document: '123', shipping_address: { zip: '123', state: 'rio' } });
    assert.equal(partial.cpf, ''); assert.equal(partial.zip, ''); assert.equal(partial.state, '');

    // A entrega lê só a última compra da própria conta e preenche só os campos vazios.
    const checkout = readFileSync('src/pages/CheckoutPage.jsx', 'utf8');
    assert.match(checkout, /from\('orders'\)\.select\('shipping_address,customer_document'\)\s*\.eq\('customer_id', customerId\)\.order\('created_at', \{ ascending: false \}\)\.limit\(1\)/);
    assert.match(checkout, /setForm\(current => fillEmpty\(current, saved\)\.form\)/);
    assert.doesNotMatch(readFileSync('src/utils/lastDelivery.js', 'utf8'), /localStorage|sessionStorage/, 'CPF e endereço não vão para o armazenamento do navegador');
    console.log('Last delivery checks passed: last order fills only empty fields, a different CEP keeps the old address out, typed data is kept and odd formats are ignored. Synthetic data only.');
} finally { await server.close(); }
