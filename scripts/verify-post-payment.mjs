// Pós-pagamento: confirmação completa, alertas de pedidos pagos no admin e avisos automáticos (e-mail + webhook).
// Só dados sintéticos, com banco e rede simulados. Nenhum e-mail ou cobrança real.
// Uso: node --experimental-vm-modules scripts/verify-post-payment.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { SourceTextModule, createContext } from 'node:vm';
import { createHmac, webcrypto } from 'node:crypto';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const orderId = '11111111-2222-4333-8444-555555555555';
const syntheticOrder = {
    id: orderId,
    customer_email: 'cliente.sintetico@example.invalid',
    subtotal: 120,
    discount_amount: 12,
    discount_code: 'PARCEIRA10',
    shipping_amount: 18.5,
    total: 126.5,
    status: 'paid',
    payment_status: 'paid',
    payment_method: 'credit_card',
    payment_details: { installments: 3, method_id: 'visa' },
    paid_at: '2026-12-01T15:30:00Z',
    created_at: '2026-12-01T15:28:00Z',
    carrier: '',
    tracking_code: '',
    shipping_address: {
        name: 'Maria <script>alert(1)</script> Teste',
        phone: '(22) 99999-0000',
        zip: '28900000',
        address: 'Rua Exemplo, Centro — Cabo Frio/RJ',
        number: '42',
        complement: 'Apto 201',
        neighborhood: 'Centro',
        city: 'Cabo Frio',
        state: 'RJ',
        delivery: { ok: true, local: false, label: 'Correios SEDEX', days_min: 2, days_max: 4, free: false },
    },
    order_items: [
        { product_id: 10, product_name: 'Creatina & <Magnésio>', unit_price: 60, quantity: 2, variant: { size_label: '300g', flavor_label: 'Natural' } },
    ],
};

// ===== 1) Helpers e renderização da confirmação completa + alertas do admin =====
const server = await createServer({
    configLoader: 'native', server: { middlewareMode: true }, cacheDir: 'node_modules/.vite-post-payment-test', optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{ name: 'isolated-post-payment', enforce: 'pre', transform(code, id) {
        const path = id.replaceAll('\\', '/').split('?')[0];
        if (path.endsWith('/src/lib/supabaseClient.ts')) return { code: 'export const supabase = {};', map: null };
        if (path.endsWith('/src/context/StoreContext.jsx')) return { code: 'export const useStore = () => ({ customer: globalThis.__TEST_CUSTOMER ?? null, authReady: true, staffRole: null, settleCart() {}, cart: [] });', map: null };
        if (path.endsWith('/src/components/StoreLayout.jsx')) return { code: 'export default function StoreLayout({ children }) { return children; }', map: null };
        if (path.endsWith('/src/pages/PaymentReturnPage.jsx')) {
            return {
                code: code
                    .replace('const [order, setOrder] = useState(null);', 'const [order, setOrder] = useState(globalThis.__TEST_ORDER ?? null);')
                    .replace('const [checked, setChecked] = useState(false);', 'const [checked, setChecked] = useState(true);'),
                map: null,
            };
        }
    } }],
});

try {
    const confirmation = await server.ssrLoadModule('/src/utils/orderConfirmation.js');
    assert.equal(confirmation.orderNumber(orderId), '55555555');
    assert.equal(confirmation.orderVariantText({ size_label: '300g', flavor_label: 'Limão' }), '300g · Limão');
    assert.equal(confirmation.paymentMethodLabel({ payment_method: 'pix' }), 'Pix');
    assert.equal(confirmation.paymentMethodLabel({ payment_method: 'credit_card', payment_details: { installments: 3 } }), 'Cartão de crédito em 3x');
    assert.equal(confirmation.paymentMethodLabel({ payment_method: 'credit_card', payment_details: { installments: 1 } }), 'Cartão de crédito à vista');
    assert.equal(confirmation.shippingPriceLabel({ shipping_amount: 0, shipping_address: {} }), 'Grátis');
    assert.equal(confirmation.shippingPriceLabel({ shipping_amount: 0, shipping_address: { delivery: { local: true } } }), 'A combinar');
    assert.match(confirmation.formatOrderDateTime('2026-12-01T15:30:00Z'), /01\/12\/2026 às 12:30/);
    const waUrl = confirmation.orderWhatsAppUrl(syntheticOrder, { paid: true });
    assert.match(waUrl, /55555555/);
    assert.ok(!decodeURIComponent(waUrl).includes('Creatina'), 'WhatsApp nunca cita nome de produto (LGPD)');
    assert.equal(confirmation.orderItemsBrief(syntheticOrder.order_items), '2 itens · Creatina & <Magnésio>');

    // Alertas de pedido pago no admin.
    const alerts = await server.ssrLoadModule('/src/utils/orderAlerts.js');
    const first = alerts.diffNewPaidOrders(null, [{ id: 'a' }, { id: 'b' }]);
    assert.deepEqual(first.added, [], 'primeira leitura não dispara enxurrada de avisos antigos');
    const second = alerts.diffNewPaidOrders(first.nextIds, [{ id: 'c', total: 50, payment_method: 'pix', customer_name: 'Ana Souza' }, { id: 'a' }]);
    assert.deepEqual(second.added.map(o => o.id), ['c'], 'avisa apenas o pedido pago novo');
    const repeat = alerts.diffNewPaidOrders(second.nextIds, [{ id: 'c' }, { id: 'a' }]);
    assert.deepEqual(repeat.added, [], 'não repete aviso para o mesmo pedido');
    const alertCopy = alerts.paidOrderAlertText({ id: orderId, total: 126.5, payment_method: 'pix', customer_name: 'Ana Souza' });
    assert.equal(alertCopy.title, 'Novo pedido pago #55555555');
    assert.ok(alertCopy.description.includes('Pix') && alertCopy.description.includes('Ana'));

    // Render SSR da página de confirmação.
    const { default: PaymentReturnPage } = await server.ssrLoadModule('/src/pages/PaymentReturnPage.jsx');
    globalThis.__TEST_CUSTOMER = null;
    globalThis.__TEST_ORDER = null;
    const guestHtml = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [`/pedido/retorno?pedido=${orderId}`] }, createElement(PaymentReturnPage)));
    assert.ok(guestHtml.includes('Entre para ver seu pedido') && guestHtml.includes('Entrar na minha conta'));

    globalThis.__TEST_CUSTOMER = { id: 'user-1', email: 'cliente.sintetico@example.invalid' };
    globalThis.__TEST_ORDER = syntheticOrder;
    const paidHtml = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [`/pedido/retorno?pedido=${orderId}`] }, createElement(PaymentReturnPage)));
    assert.ok(paidHtml.includes('Pagamento confirmado') && paidHtml.includes('Pedido #55555555'));
    assert.ok(paidHtml.includes('Creatina &amp; &lt;Magnésio&gt;') && paidHtml.includes('300g · Natural'));
    assert.ok(paidHtml.includes('Cartão de crédito em 3x') && paidHtml.includes('Cupom PARCEIRA10'));
    assert.ok(paidHtml.includes('Rua Exemplo, 42') && paidHtml.includes('Correios SEDEX'));
    assert.ok(paidHtml.includes('Falar com a farmácia no WhatsApp') && paidHtml.includes('Acompanhar em Minha conta'));
    assert.ok(!paidHtml.includes('<script>alert(1)</script>'), 'React escapa HTML');

    // ===== 2) Módulo _shared/order-notifications.ts (Resend + webhook) =====
    const env = new Map();
    const fetchCalls = [];
    const logs = [];
    let fetchStatus = 200;
    let dbReads = 0;

    const fakeDb = {
        from(table) {
            dbReads += 1;
            return {
                select() { return this; },
                eq() { return this; },
                maybeSingle() {
                    if (table === 'orders') return Promise.resolve({ data: syntheticOrder, error: null });
                    return Promise.resolve({ data: null, error: null });
                },
                then(resolve) {
                    if (table === 'admins') return Promise.resolve({ data: [{ email: 'admin1@example.invalid' }, { email: 'admin2@example.invalid' }], error: null }).then(resolve);
                    return Promise.resolve({ data: [], error: null }).then(resolve);
                },
            };
        },
    };
    const fakeFetch = async (url, init = {}) => {
        fetchCalls.push({ url: String(url), method: init.method, headers: init.headers, body: JSON.parse(String(init.body || '{}')) });
        return { ok: fetchStatus >= 200 && fetchStatus < 300, status: fetchStatus };
    };
    const context = createContext({
        Number, Array, Set, Math, Date, String, Boolean, JSON, RegExp, Object, Promise, Intl,
        URL, AbortController, setTimeout, clearTimeout, encodeURIComponent,
        TextEncoder, Uint8Array, crypto: webcrypto,
        console: { log: (...a) => logs.push(a), error: (...a) => logs.push(a), warn: (...a) => logs.push(a) },
        fetch: fakeFetch,
        Deno: { env: { get: key => env.get(key) } },
    });
    const mod = new SourceTextModule(stripTypeScriptTypes(readFileSync('supabase/functions/_shared/order-notifications.ts', 'utf8')), { context });
    await mod.link(() => { throw new Error('order-notifications.ts não pode importar módulos externos'); });
    await mod.evaluate();
    const { notifyOrderPaid, orderEmailConfigured } = mod.namespace;

    // Sem segredos: não consulta banco nem chama rede.
    assert.equal(orderEmailConfigured(), false);
    const skipped = await notifyOrderPaid(fakeDb, orderId);
    assert.equal(skipped.skipped, true);
    assert.equal(dbReads, 0);
    assert.equal(fetchCalls.length, 0);

    // Com Resend + Webhook assinados: envia e-mail ao cliente, e-mail aos admins e webhook assinado.
    env.set('RESEND_API_KEY', 're_test_synthetic_key');
    env.set('ORDER_EMAIL_FROM', 'Graphène Manipulações <pedidos@graphenemanipulacoes.com.br>');
    env.set('ORDER_PAID_WEBHOOK_URL', 'https://hooks.example.com/order-paid');
    env.set('ORDER_PAID_WEBHOOK_SECRET', 'segredo-sintetico-webhook');
    assert.equal(orderEmailConfigured(), true);
    const sent = await notifyOrderPaid(fakeDb, orderId);
    assert.equal(sent.skipped, false);
    assert.equal(sent.channels, 3);
    assert.equal(fetchCalls.length, 3);

    const customerCall = fetchCalls.find(c => c.url === 'https://api.resend.com/emails' && c.body.to.includes('cliente.sintetico@example.invalid'));
    const teamCall = fetchCalls.find(c => c.url === 'https://api.resend.com/emails' && c.body.to.includes('admin1@example.invalid'));
    const webhookCall = fetchCalls.find(c => c.url === 'https://hooks.example.com/order-paid');
    assert.ok(customerCall, 'envia e-mail ao cliente');
    assert.equal(customerCall.headers['Idempotency-Key'], `order-paid-customer-${orderId}`);
    assert.ok(customerCall.body.subject.includes('#55555555'));
    assert.ok(!customerCall.body.html.includes('<script>alert(1)</script>'), 'HTML do cliente escapa script');
    assert.ok(customerCall.body.html.includes('Creatina &amp; &lt;Magnésio&gt;'));
    assert.ok(!customerCall.body.html.includes('52998224725'), 'sem CPF no e-mail');

    assert.ok(teamCall, 'envia aviso para a lista de admins quando ORDER_ALERT_EMAILS não está definido');
    assert.deepEqual(teamCall.body.to, ['admin1@example.invalid', 'admin2@example.invalid']);
    assert.equal(teamCall.headers['Idempotency-Key'], `order-paid-team-${orderId}`);
    assert.ok(teamCall.body.html.includes('https://wa.me/5522999990000'));

    assert.ok(webhookCall, 'dispara webhook de pedido pago');
    assert.equal(webhookCall.body.type, 'order.paid');
    assert.equal(webhookCall.body.data.code, '55555555');
    assert.equal(webhookCall.body.data.itemCount, 2);
    const ts = webhookCall.headers['x-graphene-timestamp'];
    const expectedSig = `sha256=${createHmac('sha256', 'segredo-sintetico-webhook').update(`${ts}.${JSON.stringify(webhookCall.body)}`).digest('hex')}`;
    assert.equal(webhookCall.headers['x-graphene-signature'], expectedSig, 'assinatura HMAC válida');

    // URL insegura (http ou localhost) é recusada.
    fetchCalls.length = 0;
    env.delete('RESEND_API_KEY');
    env.set('ORDER_PAID_WEBHOOK_URL', 'http://127.0.0.1:8080/hook');
    const blocked = await notifyOrderPaid(fakeDb, orderId);
    assert.equal(blocked.skipped, true);
    assert.equal(fetchCalls.length, 0);

    // Erro 500 no Resend não derruba a função nem vaza dados pessoais no log.
    env.set('RESEND_API_KEY', 're_test_synthetic_key');
    env.delete('ORDER_PAID_WEBHOOK_URL');
    fetchStatus = 500;
    await notifyOrderPaid(fakeDb, orderId);
    const logDump = JSON.stringify(logs);
    assert.ok(logDump.includes('order_notify_failed'));
    assert.ok(!logDump.includes('cliente.sintetico@example.invalid') && !logDump.includes('Maria') && !logDump.includes('re_test_synthetic_key'), 'log sem dados pessoais nem chave');

    console.log('Post-payment checks passed: complete confirmation UI, admin live paid-order diff/alerts, branded HTML emails with XSS escaping and idempotency, signed webhook and safe failure logs. Synthetic data only.');
} finally {
    delete globalThis.__TEST_CUSTOMER;
    delete globalThis.__TEST_ORDER;
    await server.close();
}
