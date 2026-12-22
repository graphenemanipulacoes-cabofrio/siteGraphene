// Cancelamento pedido pelo cliente em Minha conta: regras da tela (src/utils/orderCancellation.js), avisos do
// painel (src/utils/orderAlerts.js) e a função order-cancel com Mercado Pago, sessão e banco simulados.
// Nenhum pagamento real é consultado ou estornado. A RPC request_order_cancellation e o gatilho são simulados
// com as mesmas regras da migração cancelamento_pelo_cliente (as regras reais são conferidas no banco).
// Uso: node --experimental-vm-modules scripts/verify-order-cancel.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { SourceTextModule, SyntheticModule, createContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { cancelErrorMessage, cancellationMode, cancellationStatusText, orderCancellation } from '../src/utils/orderCancellation.js';
import { createServer } from 'vite';

// orderAlerts.js usa imports sem extensão (resolvidos pelo Vite).
const vite = await createServer({ configFile: false, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, cacheDir: 'node_modules/.vite-order-cancel-test', optimizeDeps: { noDiscovery: true, include: [] } });
const { cancellationAlertItems, cancellationAlertText, diffNewPaidOrders } = await vite.ssrLoadModule('/src/utils/orderAlerts.js');
await vite.close();

const day = 86_400_000;
const now = Date.now(); // A função order-cancel usa o relógio real: data fixa faz o teste vencer em 7 dias.
const ago = days => new Date(now - days * day).toISOString();

// ---- Regras da tela ----
const paid = { id: 'a', status: 'paid', payment_status: 'paid', paid_at: ago(1), created_at: ago(1) };
assert.equal(cancellationMode(paid, now), 'auto', 'pago e não preparado: reembolso na hora');
assert.equal(cancellationMode({ ...paid, paid_at: ago(8) }, now), 'review', 'pago há mais de 7 dias: análise');
assert.equal(cancellationMode({ ...paid, status: 'processing' }, now), 'review');
assert.equal(cancellationMode({ ...paid, status: 'shipped', paid_at: ago(30) }, now), 'review');
assert.equal(cancellationMode({ ...paid, status: 'delivered', delivered_at: ago(6) }, now), 'review', 'entregue há até 7 dias');
assert.equal(cancellationMode({ ...paid, status: 'delivered', delivered_at: ago(8) }, now), null, 'entregue há mais de 7 dias');
assert.equal(cancellationMode({ ...paid, status: 'delivered', delivered_at: null, updated_at: ago(3) }, now), 'review', 'sem data de entrega usa a última alteração');
assert.equal(cancellationMode({ ...paid, payment_status: 'pending', status: 'awaiting_payment' }, now), null, 'sem pagamento não há o que devolver');
assert.equal(cancellationMode({ ...paid, payment_status: 'refunded', status: 'cancelled' }, now), null);
assert.equal(cancellationMode({ ...paid, status: 'cancelled' }, now), null);
assert.equal(cancellationMode({ ...paid, order_cancellations: [{ status: 'review' }] }, now), null, 'um pedido de cancelamento por pedido');
assert.equal(cancellationMode({ ...paid, order_cancellations: { status: 'declined' } }, now), null);
assert.equal(cancellationMode(null, now), null);
assert.deepEqual(orderCancellation({ order_cancellations: [] }), null);
assert.deepEqual(orderCancellation({ order_cancellations: [{ id: 1 }] }), { id: 1 });
assert.deepEqual(orderCancellation({ order_cancellations: { id: 2 } }), { id: 2 });
assert.match(cancellationStatusText({ status: 'refunded', requested_at: ago(0) }), /Reembolso feito/);
assert.match(cancellationStatusText({ status: 'review' }, { payment_status: 'refunded' }), /Reembolso feito/, 'estorno pela farmácia também aparece como feito');
assert.match(cancellationStatusText({ status: 'refunding' }), /processamento/);
assert.match(cancellationStatusText({ status: 'declined', answer: 'Produto já manipulado.' }), /Produto já manipulado\./);
assert.match(cancellationStatusText({ status: 'review' }), /análise/);
assert.equal(cancellationStatusText(null), '');
assert.match(cancelErrorMessage('deadline_passed'), /7 dias/);
assert.match(cancelErrorMessage('qualquer_coisa'), /Não foi possível/);

// ---- Avisos do painel: só novidades depois de abrir o painel; recusa e estorno da farmácia não avisam ----
const summaryRows = [
  { id: 'o1', mode: 'auto', status: 'refunded', total: 90, customer_name: 'Cliente Teste' },
  { id: 'o2', mode: 'review', status: 'refunded', total: 50, customer_name: '' },
  { id: 'o3', mode: 'review', status: 'declined', total: 50, customer_name: '' },
];
const first = diffNewPaidOrders(null, cancellationAlertItems(summaryRows));
assert.equal(first.added.length, 0, 'primeira leitura só guarda');
const second = diffNewPaidOrders(first.nextIds, cancellationAlertItems([{ id: 'o4', mode: 'review', status: 'review', total: 120, customer_name: 'Maria Teste' }, ...summaryRows]));
assert.deepEqual(second.added.map(item => item.orderId), ['o4']);
assert.match(cancellationAlertText(second.added[0]).title, /para analisar/);
assert.match(cancellationAlertText(second.added[0]).description, /Maria/);
const third = diffNewPaidOrders(second.nextIds, cancellationAlertItems([{ id: 'o5', mode: 'auto', status: 'refunding', total: 10 }, { id: 'o4', mode: 'review', status: 'review', total: 120 }]));
assert.deepEqual(third.added.map(item => item.orderId), ['o5']);
assert.match(cancellationAlertText(third.added[0]).description, /não prepare/);
const fourth = diffNewPaidOrders(third.nextIds, cancellationAlertItems([{ id: 'o5', mode: 'auto', status: 'review', total: 10 }]));
assert.deepEqual(fourth.added.map(item => item.orderId), ['o5'], 'estorno automático que falhou volta a avisar, agora para analisar');
assert.equal(cancellationAlertItems([{ id: 'o6', mode: 'auto', status: 'declined' }]).length, 0);
assert.equal(cancellationAlertItems(null).length, 0);

// ---- Função order-cancel ----
const site = 'https://www.graphenemanipulacoes.com.br';
const orderId = '11111111-1111-4111-8111-111111111111';
const otherOrderId = '22222222-2222-4222-8222-222222222222';
const customerId = '44444444-4444-4444-8444-444444444444';
const strangerId = '55555555-5555-4555-8555-555555555555';
const baseOrder = { id: orderId, customer_id: customerId, total: 150, status: 'paid', payment_status: 'paid', payment_provider: 'mercado_pago', paid_payment_id: '987654321', payment_details: { payment_id: '987654321' }, paid_at: ago(1), created_at: ago(1), delivered_at: null, updated_at: ago(1) };
const mpPayment = (extra = {}) => ({ id: 987654321, external_reference: orderId, status: 'approved', transaction_amount: 150, ...extra });
const state = {};
const reset = (order = baseOrder) => Object.assign(state, {
  order: structuredClone(order), cancellation: null, user: { id: customerId }, rateLimited: false, rateError: false, noToken: false,
  payment: { status: 200, body: mpPayment() }, refundReply: { status: 201, body: { id: 555, amount: 150, status: 'approved' } },
  calls: [], rpc: [], audit: [], cancelUpdates: [], logs: [],
});

// RPC request_order_cancellation simulada (mesmas regras da migração).
const requestCancellation = ({ p_order_id, p_customer_id, p_reason }) => {
  const o = state.order;
  if (!o || o.id !== p_order_id || o.customer_id !== p_customer_id) return { data: null, error: { message: 'order_not_found' } };
  const reply = result => ({ data: { result, mode: state.cancellation.mode, status: state.cancellation.status, order_id: o.id, payment_status: o.payment_status, order_status: o.status, total: o.total, paid_payment_id: o.paid_payment_id || o.payment_details?.payment_id, payment_provider: o.payment_provider }, error: null });
  if (state.cancellation) return reply('existing');
  if (o.payment_status === 'refunded' || o.status === 'cancelled') return { data: null, error: { message: 'already_cancelled' } };
  if (o.payment_status !== 'paid') return { data: null, error: { message: 'not_paid' } };
  const within = value => Date.parse(value) >= Date.now() - 7 * day;
  let mode;
  if (o.status === 'paid' && within(o.paid_at || o.created_at)) mode = 'auto';
  else if (['paid', 'processing', 'shipped'].includes(o.status)) mode = 'review';
  else if (o.status === 'delivered' && within(o.delivered_at || o.updated_at)) mode = 'review';
  else return { data: null, error: { message: 'deadline_passed' } };
  state.cancellation = { mode, status: mode === 'auto' ? 'refunding' : 'review', reason: p_reason || null, order_status_at_request: o.status, refund_error: null };
  return reply('created');
};
// apply_mp_payment + gatilhos simulados: estornado antes do preparo vira cancelado e fecha o pedido de cancelamento.
const applyPayment = payment => {
  const o = state.order;
  if (payment.status === 'refunded' && o.payment_status === 'paid') {
    o.payment_status = 'refunded';
    if (['awaiting_payment', 'paid'].includes(o.status)) o.status = 'cancelled';
    if (state.cancellation && ['refunding', 'review'].includes(state.cancellation.status)) Object.assign(state.cancellation, { status: 'refunded', refund_error: null });
  }
  return { decision: 'refunded', order_id: o.id, payment_status: o.payment_status, status: o.status };
};
class Query {
  constructor(table) { this.table = table; this.op = 'select'; this.filters = {}; }
  select(_columns, options) { if (options?.head) this.head = true; return this; }
  eq(key, value) { this.filters[key] = value; return this; }
  update(value) { this.op = 'update'; this.value = value; return this; }
  insert(value) { this.op = 'insert'; this.value = value; return this; }
  maybeSingle() { return this; }
  then(resolve, reject) {
    let result = { data: null, error: null };
    if (this.table === 'admin_audit_log' && this.op === 'insert') state.audit.push(this.value);
    else if (this.table === 'admin_audit_log' && this.head) result = { data: null, count: state.audit.filter(entry => entry.action === this.filters.action && entry.target === this.filters.target).length, error: null };
    else if (this.table === 'order_cancellations' && this.op === 'update') {
      state.cancelUpdates.push({ value: this.value, filters: this.filters });
      if (state.cancellation && this.filters.order_id === state.order.id && state.cancellation.status === this.filters.status) Object.assign(state.cancellation, this.value);
    } else if (this.table === 'orders' && this.op === 'update') throw new Error('o pedido nunca é gravado direto');
    else if (this.op === 'select') result = { data: [], error: null };
    return Promise.resolve(result).then(resolve, reject);
  }
}
const client = {
  auth: { getUser: async () => state.user ? { data: { user: state.user }, error: null } : { data: { user: null }, error: { message: 'invalid' } } },
  from: table => new Query(table),
  rpc: async (name, args) => {
    state.rpc.push({ name, args: structuredClone(args) });
    if (name === 'take_rate_limit') return state.rateError ? { data: null, error: { message: 'x' } } : { data: !state.rateLimited, error: null };
    if (name === 'request_order_cancellation') return requestCancellation(args);
    if (name === 'apply_mp_payment') return { data: applyPayment(args.p_payment), error: null };
    throw new Error(`RPC inesperada: ${name}`);
  },
};
const fakeFetch = async (url, init = {}) => {
  const target = String(url);
  assert.match(target, /^https:\/\/api\.mercadopago\.com\/v1\/payments\/987654321(\/refunds)?$/, `Só o pagamento do pedido: ${target}`);
  const method = init.method || 'GET';
  state.calls.push({ route: `${method} ${target.replace('https://api.mercadopago.com', '')}`, headers: init.headers || {} });
  let reply = state.payment;
  if (target.endsWith('/refunds') && method === 'GET') reply = { status: 200, body: [] };
  else if (target.endsWith('/refunds')) {
    reply = state.refundReply;
    if (!reply.mode && reply.status < 300 && reply.body.status === 'approved') state.payment = { status: 200, body: { ...state.payment.body, status: 'refunded' } };
  }
  if (reply.mode === 'network') throw new TypeError('rede sintética');
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } });
};
let handler;
const env = key => ({ SITE_URL: site, SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'anon-de-teste', SUPABASE_SERVICE_ROLE_KEY: 'service-role-de-teste', MERCADO_PAGO_ACCESS_TOKEN: state.noToken ? undefined : 'TEST-token-de-teste' })[key];
const context = createContext({ Number, Array, Set, Math, Date, String, JSON, RegExp, Object, Promise, btoa, atob, crypto: webcrypto, TextEncoder, Uint8Array, URL, Request, Response, Headers, AbortSignal, DOMException, structuredClone, console: { ...console, error: (...args) => state.logs.push(args) }, fetch: fakeFetch, Deno: { env: { get: env }, serve: fn => { handler = fn; } } });
const read = path => new SourceTextModule(stripTypeScriptTypes(readFileSync(path, 'utf8')), { context });
const modules = {
  'counter-security': read('supabase/functions/_shared/counter-security.ts'),
  'mercado-pago': read('supabase/functions/_shared/mercado-pago.ts'),
  http: read('supabase/functions/_shared/http.ts'),
};
const supabase = new SyntheticModule(['createClient'], function () { this.setExport('createClient', () => client); }, { context });
const main = read('supabase/functions/order-cancel/index.ts');
await main.link(specifier => specifier.includes('supabase-js') ? supabase : modules[Object.keys(modules).find(name => specifier.includes(name))] || modules.http);
await main.evaluate();

const call = async (body, { origin = site, method = 'POST' } = {}) => {
  const response = await handler(new Request('https://project.supabase.co/functions/v1/order-cancel', { method, headers: { origin, 'content-type': 'application/json', authorization: 'Bearer token-de-teste' }, body: method === 'POST' ? JSON.stringify(body) : undefined }));
  const data = await response.json();
  delete data.requestId;
  return { status: response.status, data };
};
const cancel = (extra = {}) => call({ action: 'request', orderId, reason: 'Comprei errado', ...extra });
const routes = () => state.calls.map(entry => entry.route);

// Origem, sessão, corpo e limite de tentativas.
reset();
assert.equal((await call({ action: 'request', orderId }, { origin: 'https://golpe.example' })).status, 403);
assert.equal(state.rpc.length, 0);
state.user = null;
assert.deepEqual(await cancel(), { status: 401, data: { error: 'authentication_required' } });
reset();
assert.equal((await call({ action: 'outra', orderId })).status, 400);
assert.equal((await cancel({ orderId: 'nao-e-pedido' })).status, 400);
reset(); state.rateLimited = true;
assert.deepEqual(await cancel(), { status: 429, data: { error: 'too_many_requests' } });
reset(); state.rateError = true;
assert.equal((await cancel()).status, 503);
assert.equal(state.rpc.some(entry => entry.name === 'request_order_cancellation'), false);

// Pedido de outra pessoa ou inexistente: 404, sem dizer qual.
reset(); state.user = { id: strangerId };
assert.deepEqual(await cancel(), { status: 404, data: { error: 'order_not_found' } });
reset();
assert.deepEqual(await cancel({ orderId: otherOrderId }), { status: 404, data: { error: 'order_not_found' } });
for (const [order, error] of [
  [{ ...baseOrder, payment_status: 'pending', status: 'awaiting_payment' }, 'not_paid'],
  [{ ...baseOrder, payment_status: 'refunded', status: 'cancelled' }, 'already_cancelled'],
  [{ ...baseOrder, status: 'delivered', delivered_at: ago(9) }, 'deadline_passed'],
]) {
  reset(order);
  assert.deepEqual(await cancel(), { status: 409, data: { error } });
  assert.equal(state.calls.length, 0, 'nada vai ao Mercado Pago');
}

// Automático: confere o pagamento, estorna com a mesma chave do painel e grava pela RPC.
reset();
assert.deepEqual(await cancel({ reason: 'Comprei\u0000 errado' }), { status: 200, data: { orderId, mode: 'auto', status: 'refunded' } });
assert.deepEqual(routes(), ['GET /v1/payments/987654321', 'POST /v1/payments/987654321/refunds', 'GET /v1/payments/987654321']);
assert.equal(state.calls[1].headers['X-Idempotency-Key'], 'graphene-refund-987654321', 'mesma chave do estorno pelo painel: nunca devolve duas vezes');
assert.equal(state.rpc.find(entry => entry.name === 'request_order_cancellation').args.p_reason, 'Comprei  errado', 'sem caracteres de controle');
assert.equal(state.rpc.find(entry => entry.name === 'request_order_cancellation').args.p_customer_id, customerId, 'o cliente vem da sessão, nunca do corpo');
assert.equal(state.rpc.find(entry => entry.name === 'apply_mp_payment').args.p_source, 'refund');
assert.equal(state.order.status, 'cancelled');
assert.equal(state.order.payment_status, 'refunded');
assert.equal(state.cancellation.status, 'refunded');
const audit = state.audit.find(entry => entry.action === 'customer_cancel_refund');
assert.equal(audit.actor, `cliente:${customerId}`);
assert.equal(audit.details.amount, 150);
assert.equal(JSON.stringify(state.audit).includes('Comprei'), false, 'o motivo do cliente não vai para o registro');
assert.equal(JSON.stringify(state.logs).includes('Comprei'), false, 'nem para os logs');

// Pedir de novo: devolve o que já foi feito, sem novo estorno.
state.calls = [];
assert.deepEqual(await cancel(), { status: 200, data: { orderId, mode: 'auto', status: 'refunded' } }, 'devolve o cancelamento já feito');
assert.equal(state.calls.length, 0);

// Análise da farmácia: em preparação, enviado, entregue há até 7 dias, ou "Pago" há mais de 7 dias.
for (const order of [{ ...baseOrder, status: 'processing' }, { ...baseOrder, status: 'shipped' }, { ...baseOrder, status: 'delivered', delivered_at: ago(2) }, { ...baseOrder, paid_at: ago(10) }]) {
  reset(order);
  assert.deepEqual(await cancel(), { status: 200, data: { orderId, mode: 'review', status: 'review' } }, order.status);
  assert.equal(state.calls.length, 0, 'nenhum estorno sem a farmácia');
  assert.equal(state.order.payment_status, 'paid');
  assert.equal(state.cancellation.order_status_at_request, order.status);
}
// Repetir o pedido em análise não cria outro nem estorna.
assert.deepEqual(await cancel(), { status: 200, data: { orderId, mode: 'review', status: 'review' } });
assert.equal(state.calls.length, 0);

// Falhas do estorno automático: vai para a farmácia com o motivo, sem estornar.
for (const [setup, error, expectedRoutes] of [
  [() => { state.noToken = true; }, 'provider_not_configured', []],
  [() => { state.order.payment_provider = 'outro'; }, 'payment_not_refundable', []],
  [() => { state.order.paid_payment_id = null; state.order.payment_details = {}; }, 'payment_not_refundable', []],
  [() => { state.payment = { status: 404, body: {} }; }, 'payment_not_found', ['GET /v1/payments/987654321']],
  [() => { state.payment = { mode: 'network' }; }, 'payment_provider_unavailable', ['GET /v1/payments/987654321']],
  [() => { state.payment.body.external_reference = otherOrderId; }, 'payment_mismatch', ['GET /v1/payments/987654321']],
  [() => { state.payment.body.transaction_amount = 149.5; }, 'payment_mismatch', ['GET /v1/payments/987654321']],
  [() => { state.payment.body.status = 'in_mediation'; }, 'payment_not_refundable', ['GET /v1/payments/987654321']],
  [() => { state.refundReply = { status: 400, body: { message: 'insufficient_funds' } }; }, null, null],
]) {
  reset(); setup();
  const result = await cancel();
  assert.deepEqual(result, { status: 200, data: { orderId, mode: 'auto', status: 'review', refundError: true } }, String(error));
  assert.equal(state.cancellation.status, 'review');
  assert.match(state.cancellation.refund_error, /^[a-z_]{1,60}$/);
  if (error) assert.equal(state.cancellation.refund_error, error);
  if (expectedRoutes) assert.deepEqual(routes(), expectedRoutes);
  assert.equal(state.order.payment_status, 'paid', 'nada foi devolvido');
}

// Estorno aceito e ainda em processamento (Pix em contingência): fica "em andamento".
reset(); state.refundReply = { status: 201, body: { id: 556, amount: 150, status: 'in_process' } };
assert.deepEqual(await cancel(), { status: 200, data: { orderId, mode: 'auto', status: 'refunding', pending: true } });
assert.equal(state.cancellation.status, 'refunding');
assert.equal(state.order.payment_status, 'paid', 'o aviso do Mercado Pago grava quando terminar');
// Repetir enquanto processa retoma com a mesma chave (o Mercado Pago não devolve duas vezes).
state.refundReply = { status: 201, body: { id: 556, amount: 150, status: 'approved' } };
assert.deepEqual(await cancel(), { status: 200, data: { orderId, mode: 'auto', status: 'refunded' } });
assert.equal(state.calls.filter(entry => entry.route.startsWith('POST')).every(entry => entry.headers['X-Idempotency-Key'] === 'graphene-refund-987654321'), true);

// Pagamento já estornado no Mercado Pago (aviso perdido): só grava, sem novo estorno.
reset(); state.payment.body.status = 'refunded';
assert.deepEqual(await cancel(), { status: 200, data: { orderId, mode: 'auto', status: 'refunded' } });
assert.equal(routes().some(route => route.startsWith('POST')), false, 'sem novo estorno');

console.log('verify-order-cancel: ok');
