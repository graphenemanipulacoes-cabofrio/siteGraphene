import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { SourceTextModule, SyntheticModule, createContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { safeLink, whatsappLink, addressText, readCounterSession, clearCounterSession } from '../src/utils/counter.js';

const storage = new Map();
globalThis.localStorage = { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
assert.equal(readCounterSession(), null);
storage.set('graphene_counter_session', JSON.stringify({ token: 'a'.repeat(64), user: { username: 'equipe' } }));
assert.equal(readCounterSession().token, 'a'.repeat(64)); // No artificial client expiry.
clearCounterSession(); assert.equal(readCounterSession(), null);
assert.equal(safeLink('javascript:alert(1)'), null);
assert.equal(safeLink('data:text/html,secret'), null);
assert.equal(safeLink('https://example.com/nota'), 'https://example.com/nota');
assert.equal(whatsappLink('(22) 99936-1256'), 'https://wa.me/5522999361256');
assert.equal(whatsappLink('123'), null);
assert.match(addressText({ name: 'Cliente teste', address: 'Rua teste', number: '10', zip: '28900-000' }), /Rua teste, 10/);

let handler;
const calls = [];
const rpcCalls = [];
const state = { session: null, adminSession: null, account: null, adminRecord: null, rateAllowed: true, authUsers: {}, existingAccount: null };
const authAdminCalls = [];
class Query {
  constructor(table) { this.table = table; this.filters = []; this.operation = 'read'; calls.push(this); }
  select(columns, options) { this.columns = columns; this.options = options; return this; }
  eq(key, value) { this.filters.push(['eq', key, value]); return this; }
  ilike(key, value) { this.filters.push(['ilike', key, value]); return this; }
  contains(key, value) { this.filters.push(['contains', key, value]); return this; }
  gt(key, value) { this.filters.push(['gt', key, value]); return this; }
  gte(key, value) { this.filters.push(['gte', key, value]); return this; }
  lte(key, value) { this.filters.push(['lte', key, value]); return this; }
  lt(key, value) { this.filters.push(['lt', key, value]); return this; }
  is(key, value) { this.filters.push(['is', key, value]); return this; }
  in(key, value) { this.filters.push(['in', key, value]); return this; }
  or(value) { this.filters.push(['or', value]); return this; }
  order() { return this; }
  range(from, to) { this.rangeValue = [from, to]; return this; }
  insert(value) { this.operation = 'insert'; this.value = value; return this; }
  update(value) { this.operation = 'update'; this.value = value; return this; }
  delete() { this.operation = 'delete'; return this; }
  maybeSingle() { this.isSingle = true; return this; }
  single() { this.isSingle = true; return this; }
  limit() { return this; }
  result() {
    if (this.table === 'materias_primas' && this.operation === 'delete') return { data: [{ id: 5 }], error: null };
    if (this.table === 'materias_primas' && this.isSingle) return { data: { id: 5, display_order: 11, ...this.value }, error: null };
    if (this.table === 'materias_primas') return { data: [{ id: 5, name: 'Matéria-prima de teste', category: 'Categoria teste' }], error: null };
    if (this.table === 'counter_sessions' && this.isSingle) return { data: state.session, error: null };
    if (this.table === 'counter_accounts' && this.isSingle) return { data: state.account, error: null };
    if (this.table === 'admin_sessions' && this.isSingle) return { data: state.adminSession, error: null };
    if (this.table === 'admins' && this.isSingle) return { data: state.adminRecord, error: null };
    if (this.table === 'orders') return { data: [], error: null, count: 0 };
    if (this.table === 'solicitacoes' && this.isSingle) return { data: null, error: null };
    if (this.table === 'loja_config' && this.isSingle) return { data: { frete: { free_min: null, national_subsidy_pct: 5, origin: { address: 'Loja' }, local: { ranges: [['28890000', '28979999']] }, cities: [{ id: 'cabo-frio', label: 'Cabo Frio', ranges: [['28900000', '28924999']], price: 10, free_min: 100, days_min: 1, days_max: 2, pickup: true }, { id: 'macae', label: 'Macaé', ranges: [['27900000', '27997999']], price: 19.9, free_min: 100, days_min: 1, days_max: 3, pickup: false }], zones: [{ id: 'rj', label: 'RJ', ufs: ['RJ'], price: 19.9, days_min: 2, days_max: 5 }, { id: 'sul', label: 'Sul', ufs: ['PR'], price: 29.9, days_min: 5, days_max: 9 }] } }, error: null };
    if (this.table === 'sabores' && this.isSingle) return { data: { id: this.value?.id || 'morango', name: this.value?.name || 'Morango', display_order: 3 }, error: null };
    if (this.table === 'sabores') return { data: [{ id: 'morango' }, { id: 'chocolate' }], error: null };
    if (this.table === 'produtos' && this.filters.some(item => item[0] === 'contains')) return { data: [{ id: 7, options: { sizes: [], flavors: ['chocolate', 'morango'], natural: true } }], error: null };
    if (this.table === 'produtos' && this.isSingle) return { data: { id: 7, display_order: 5, name: 'Produto teste' }, error: null };
    if (this.table === 'produtos' && this.operation === 'delete') return { data: [{ id: 7 }], error: null };
    return { data: [], error: null, count: 0 };
  }
  then(resolve, reject) { return Promise.resolve(this.result()).then(resolve, reject); }
}
// Supabase Auth simulado: tokens de teste mapeados para contas sintéticas.
const auth = {
  getUser: async jwt => state.authUsers[jwt] ? { data: { user: state.authUsers[jwt] }, error: null } : { data: { user: null }, error: { message: 'invalid_jwt' } },
  admin: {
    createUser: async attributes => { authAdminCalls.push({ type: 'create', attributes }); return { data: { user: { id: '33333333-3333-4333-8333-333333333333', email: attributes.email } }, error: null }; },
    updateUserById: async (id, attributes) => { authAdminCalls.push({ type: 'update', id, attributes }); return { data: { user: { id } }, error: null }; },
  },
};
const client = { auth, storage: { from: () => ({ createSignedUploadUrl: async path => ({ data: { path, token: 'upload-token' }, error: null }) }) }, from: table => new Query(table), rpc: async (name, body) => { rpcCalls.push({ name, body }); return { data: name === 'counter_take_login_attempt' ? state.rateAllowed : name === 'auth_account_access' ? (state.existingAccount ? [state.existingAccount] : []) : '11111111-1111-4111-8111-111111111111', error: null }; } };
const context = createContext({ Number, Array, Set, Math, Date, String, btoa, atob, crypto: webcrypto, TextEncoder, Uint8Array, URL, Request, Response, console, Deno: { env: { get: name => name === 'SITE_URL' ? 'https://www.graphenemanipulacoes.com.br' : 'https://project.supabase.co' }, serve: fn => { handler = fn; } } });
const securityModule = new SourceTextModule(stripTypeScriptTypes(readFileSync('supabase/functions/_shared/counter-security.ts', 'utf8')), { context });
const httpModule = new SourceTextModule(stripTypeScriptTypes(readFileSync('supabase/functions/_shared/http.ts', 'utf8')), { context });
const clientModule = new SyntheticModule(['createClient'], function() { this.setExport('createClient', () => client); }, { context });
const main = new SourceTextModule(stripTypeScriptTypes(readFileSync('supabase/functions/balcao-api/index.ts', 'utf8')), { context });
await main.link(specifier => specifier.includes('supabase-js') ? clientModule : specifier.includes('counter-security') ? securityModule : httpModule);
await main.evaluate();
const security = securityModule.namespace;
assert.equal(security.validPassword('short'), false);
assert.equal(security.validPassword(' phrase with spaces '), true);
assert.equal(security.normalizeUsername('  BaLcao.CaboFrio '), 'balcao.cabofrio');
assert.equal(security.validUsername('a*'), false);
const hashed = await security.hashPassword(' senha-teste-segura ');
assert.match(hashed, /^pbkdf2-sha256\$600000\$/);
assert.equal(await security.verifyPassword(' senha-teste-segura ', hashed), true);
assert.equal(await security.verifyPassword('senha-teste-segura', hashed), false);
assert.notEqual(hashed, await security.hashPassword(' senha-teste-segura '));
assert.equal(security.prescriptionLocation('https://attacker.example/arquivo.pdf', 'https://project.supabase.co'), null);
assert.equal(security.prescriptionLocation('https://project.supabase.co/storage/v1/object/public/receitas/../../produtos.png', 'https://project.supabase.co'), null);
assert.equal(security.prescriptionLocation('intake/11111111-1111-4111-8111-111111111111.pdf', 'https://project.supabase.co').bucket, 'receitas-privadas');
const send = async (body, extraHeaders = {}, origin = 'https://www.graphenemanipulacoes.com.br') => {
  const response = await handler(new Request('https://project.supabase.co/functions/v1/balcao-api', { method: 'POST', headers: { origin, 'content-type': 'application/json', ...extraHeaders }, body: JSON.stringify(body) }));
  return { status: response.status, data: await response.json() };
};
assert.equal((await send({ action: 'summary' }, {}, 'https://attacker.example')).status, 403);
assert.equal((await send(null)).status, 400);
assert.equal((await send({ action: 'list_orders' })).status, 401);
assert.equal((await send({ action: 'list_accounts', sessionToken: 'a'.repeat(64) })).status, 401);
assert.equal((await send({ action: 'save_account' }, { 'x-admin-token': 'a'.repeat(64) })).status, 401);
assert.equal((await send({ action: 'update_order', sessionToken: 'a'.repeat(64) })).status, 400);
// Login pela conta do site (Supabase Auth): sem sessão válida não entra; o papel vem do e-mail.
assert.equal((await send({ action: 'login', username: 'balcao', password: 'senha-teste-segura' })).status, 401);
assert.equal((await send({ action: 'login' }, { authorization: 'Bearer token-invalido' })).status, 401);
state.authUsers['token-cliente'] = { id: '44444444-4444-4444-8444-444444444444', email: 'Cliente@Exemplo.com', email_confirmed_at: '2026-01-01' };
const customerLogin = await send({ action: 'login' }, { authorization: 'Bearer token-cliente' });
assert.equal(customerLogin.status, 403);
assert.equal(customerLogin.data.error, 'not_staff');
state.authUsers['token-balcao'] = { id: '55555555-5555-4555-8555-555555555555', email: ' Balcao@Exemplo.com ', email_confirmed_at: '2026-01-01' };
state.account = { id: '11111111-1111-4111-8111-111111111111', email: 'balcao@exemplo.com', display_name: 'Equipe teste', role: 'balcao', is_active: true, auth_version: 1 };
const authenticated = await send({ action: 'login' }, { authorization: 'Bearer token-balcao' });
assert.equal(authenticated.status, 200);
assert.match(authenticated.data.token, /^[a-f0-9]{64}$/);
assert.equal(authenticated.data.user.email, 'balcao@exemplo.com');
assert.equal(calls.filter(call => call.table === 'counter_accounts').at(-1).filters.find(item => item[1] === 'email')[2], 'balcao@exemplo.com');
const insertedSession = calls.filter(call => call.table === 'counter_sessions' && call.operation === 'insert').at(-1);
assert.equal(insertedSession.value.token_hash, await security.hashToken(authenticated.data.token));
assert.notEqual(insertedSession.value.token_hash, authenticated.data.token);
state.account.is_active = false;
assert.equal((await send({ action: 'login' }, { authorization: 'Bearer token-balcao' })).status, 403);
state.account = null;
state.adminSession = { admin_username: 'admin_teste' };
const adminHeaders = { 'x-admin-token': 'b'.repeat(64) };
assert.equal((await send({ action: 'list_accounts' }, adminHeaders)).status, 200);
// Cadastro da equipe por e-mail: sem conta no site, a senha inicial é obrigatória e cria a conta já confirmada.
state.existingAccount = null;
const withoutPassword = await send({ action: 'save_account', displayName: 'Equipe teste', email: 'nova@exemplo.com' }, adminHeaders);
assert.equal(withoutPassword.status, 400);
assert.equal(withoutPassword.data.error, 'password_required');
assert.equal((await send({ action: 'save_account', displayName: 'Equipe teste', email: 'sem-arroba' , password: 'senha-teste-segura' }, adminHeaders)).status, 400);
assert.equal((await send({ action: 'save_account', displayName: 'Equipe teste', email: 'nova@exemplo.com', password: 'curta' }, adminHeaders)).status, 400);
assert.equal((await send({ action: 'save_account', displayName: 'Equipe teste', email: ' Nova@Exemplo.com ', password: 'senha-teste-segura' }, adminHeaders)).status, 200);
assert.equal(JSON.stringify(authAdminCalls.at(-1)), JSON.stringify({ type: 'create', attributes: { email: 'nova@exemplo.com', password: 'senha-teste-segura', email_confirm: true } }));
const createAccount = rpcCalls.filter(call => call.name === 'staff_manage_account').at(-1).body;
assert.equal(createAccount.p_action, 'create');
assert.equal(createAccount.p_email, 'nova@exemplo.com');
assert.equal(createAccount.p_admin_email, 'admin_teste');
assert.equal('p_password_hash' in createAccount, false);
// Sem confirmação de e-mail, conta com senha fora da equipe pode ter sido criada por outra pessoa:
// só entra na equipe com senha nova e sem as sessões e códigos antigos.
const staffId = '22222222-2222-4222-8222-222222222222';
state.existingAccount = { id: staffId, has_password: true, is_staff: false };
const staffCallsBefore = rpcCalls.filter(call => call.name === 'staff_manage_account').length;
const needsPassword = await send({ action: 'save_account', displayName: 'Equipe teste', email: 'antiga@exemplo.com' }, adminHeaders);
assert.equal(needsPassword.status, 400);
assert.equal(needsPassword.data.error, 'existing_account_needs_password');
assert.equal(rpcCalls.filter(call => call.name === 'staff_manage_account').length, staffCallsBefore, 'sem senha nova, o papel não é concedido');
assert.equal((await send({ action: 'save_account', displayName: 'Equipe teste', email: 'antiga@exemplo.com', password: 'senha-nova-segura' }, adminHeaders)).status, 200);
assert.equal(JSON.stringify(authAdminCalls.at(-1)), JSON.stringify({ type: 'update', id: staffId, attributes: { password: 'senha-nova-segura' } }));
const staffResetAt = rpcCalls.findLastIndex(call => call.name === 'reset_account_access');
assert.equal(rpcCalls[staffResetAt].body.p_user_id, staffId);
assert.equal(rpcCalls[staffResetAt + 1].name, 'staff_manage_account', 'os acessos antigos saem antes de conceder o papel');
// Conta só com Google já provou a posse do e-mail: não precisa de senha nem perde os acessos.
state.existingAccount = { id: staffId, has_password: false, is_staff: false };
const resetsBefore = rpcCalls.filter(call => call.name === 'reset_account_access').length;
assert.equal((await send({ action: 'save_account', displayName: 'Equipe teste', email: 'google@exemplo.com' }, adminHeaders)).status, 200);
assert.equal(rpcCalls.filter(call => call.name === 'reset_account_access').length, resetsBefore);
// Conta que já é da equipe: entra com a própria senha; só troca se o admin informar uma nova.
state.existingAccount = { id: staffId, has_password: true, is_staff: true };
const authCallsBefore = authAdminCalls.length;
assert.equal((await send({ action: 'save_account', id: '11111111-1111-4111-8111-111111111111', displayName: 'Equipe teste', email: 'nova@exemplo.com', password: '', isActive: false }, adminHeaders)).status, 200);
assert.equal(authAdminCalls.length, authCallsBefore);
assert.equal(rpcCalls.at(-1).body.p_action, 'save');
assert.equal(rpcCalls.at(-1).body.p_is_active, false);
assert.equal((await send({ action: 'save_account', id: '11111111-1111-4111-8111-111111111111', displayName: 'Equipe teste', email: 'nova@exemplo.com', password: 'outra-senha-segura', isActive: true }, adminHeaders)).status, 200);
assert.equal(JSON.stringify(authAdminCalls.at(-1)), JSON.stringify({ type: 'update', id: '22222222-2222-4222-8222-222222222222', attributes: { password: 'outra-senha-segura' } }));
assert.equal((await send({ action: 'revoke_account', id: '11111111-1111-4111-8111-111111111111' }, adminHeaders)).status, 200);
assert.equal(rpcCalls.at(-1).body.p_action, 'revoke');
state.adminSession = null;
state.session = { auth_version: 1, account_id: 'test', counter_accounts: { is_active: true, auth_version: 1, username: 'balcao', display_name: 'Equipe teste' } };
assert.equal((await send({ action: 'session', sessionToken: 'a'.repeat(64) })).status, 200);
state.session.counter_accounts.is_active = false;
assert.equal((await send({ action: 'summary', sessionToken: 'a'.repeat(64) })).status, 401);
state.session.counter_accounts.is_active = true;
state.session.counter_accounts.auth_version = 2;
assert.equal((await send({ action: 'list_orders', sessionToken: 'a'.repeat(64) })).status, 401);
state.session.counter_accounts.auth_version = 1;
assert.equal((await send({ action: 'list_orders', sessionToken: 'a'.repeat(64), status: 'preparation', offset: 50 })).status, 200);
const ordersQuery = calls.filter(call => call.table === 'orders').at(-1);
assert.deepEqual(ordersQuery.rangeValue, [50, 99]);
assert.equal(ordersQuery.filters.find(item => item[0] === 'eq' && item[1] === 'payment_status')?.[2], 'paid');
assert.equal((await send({ action: 'list_orders', sessionToken: 'a'.repeat(64), from: 'nonsense' })).status, 400);
// Tipos de conta e cadastro de produtos (farmacêutico).
state.adminSession = { admin_username: 'admin_teste' };
assert.equal((await send({ action: 'save_account', displayName: 'Farmácia', email: 'farma@exemplo.com', role: 'farmaceutico' }, { 'x-admin-token': 'b'.repeat(64) })).status, 200);
assert.equal(rpcCalls.at(-1).body.p_role, 'farmaceutico');
assert.equal((await send({ action: 'save_account', displayName: 'Farmácia', email: 'farma@exemplo.com', role: 'admin' }, { 'x-admin-token': 'b'.repeat(64) })).status, 400);
assert.equal((await send({ action: 'delete_account', id: '11111111-1111-4111-8111-111111111111' }, { 'x-admin-token': 'b'.repeat(64) })).status, 200);
assert.equal(rpcCalls.at(-1).body.p_action, 'delete');
assert.equal((await send({ action: 'delete_account' }, { 'x-admin-token': 'b'.repeat(64) })).status, 400);
state.adminSession = null;
state.account = { id: '11111111-1111-4111-8111-111111111111', email: 'balcao@exemplo.com', display_name: 'Equipe teste', role: 'balcao', is_active: true, auth_version: 1 };
const staffAuth = { authorization: 'Bearer token-balcao' };
assert.equal((await send({ action: 'login', area: 'farmaceutico' }, staffAuth)).status, 403);
assert.equal((await send({ action: 'login' }, staffAuth)).status, 200);
state.account.role = 'farmaceutico';
const pharmacistLogin = await send({ action: 'login', area: 'farmaceutico' }, staffAuth);
assert.equal(pharmacistLogin.status, 200);
assert.equal(pharmacistLogin.data.user.role, 'farmaceutico');
state.account = null;
state.session.counter_accounts.role = 'balcao';
assert.equal((await send({ action: 'products_list', sessionToken: 'a'.repeat(64) })).status, 403);
for (const action of ['materials_list', 'material_save', 'material_delete', 'material_image_upload']) {
  assert.equal((await send({ action, sessionToken: 'a'.repeat(64) })).status, 403, `Balcão cannot ${action}`);
  assert.equal((await send({ action })).status, 401, `Anonymous cannot ${action}`);
}
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), name: 'X' })).status, 403);
state.session.counter_accounts.role = 'farmaceutico';
assert.equal((await send({ action: 'products_list', sessionToken: 'a'.repeat(64) })).status, 200);
const materialFixture = { name: 'Matéria-prima de teste', lab: 'Fornecedor de teste', category: 'Categoria teste', headline: 'Informação técnica', description: 'Descrição sintética', tags: ['Teste'], image_url: null };
assert.equal((await send({ action: 'materials_list', sessionToken: 'a'.repeat(64) })).data.materials.length, 1);
const materialSave = body => send({ action: 'material_save', sessionToken: 'a'.repeat(64), material: materialFixture, ...body });
assert.equal((await materialSave({})).status, 200);
assert.equal(calls.filter(call => call.table === 'materias_primas' && call.operation === 'insert').at(-1).value.display_order, 12);
assert.equal((await materialSave({ id: 5 })).status, 200);
assert.equal((await materialSave({ id: '../bad' })).status, 400);
assert.equal((await materialSave({ material: { ...materialFixture, name: '' } })).status, 400);
assert.equal((await materialSave({ material: { ...materialFixture, category: '' } })).status, 400);
assert.equal((await materialSave({ material: { ...materialFixture, tags: Array(9).fill('Tag') } })).status, 400);
for (const image_url of ['javascript:alert(1)', 'https://attacker.example/x.png', 'https://project.supabase.co/storage/v1/object/public/receitas/legacy-recipe.png']) {
  assert.equal((await materialSave({ material: { ...materialFixture, image_url } })).status, 400);
}
assert.equal((await send({ action: 'material_image_upload', sessionToken: 'a'.repeat(64), extension: 'svg' })).status, 400);
const materialUpload = await send({ action: 'material_image_upload', sessionToken: 'a'.repeat(64), extension: 'webp' });
assert.equal(materialUpload.status, 200);
assert.match(materialUpload.data.path, /^products\/material_[0-9]+_[0-9a-f-]+\.webp$/);
assert.equal((await materialSave({ id: 5, material: { ...materialFixture, image_url: `https://project.supabase.co/storage/v1/object/public/receitas/${materialUpload.data.path}` } })).status, 200);
assert.equal((await materialSave({ id: 5, material: { ...materialFixture, image_url: null } })).status, 200);
assert.equal(calls.filter(call => call.table === 'materias_primas' && call.operation === 'update').at(-1).value.image_url, null);
assert.equal((await send({ action: 'material_delete', id: 5, sessionToken: 'a'.repeat(64) })).status, 200);
assert.equal((await send({ action: 'material_delete', sessionToken: 'a'.repeat(64) })).status, 400);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), name: 'Teste', imageUrl: 'javascript:alert(1)' })).status, 400);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), name: 'Teste', price: -1 })).status, 400);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), name: '', price: 10 })).status, 400);
const created = await send({ action: 'product_save', sessionToken: 'a'.repeat(64), name: 'Teste', description: 'Descrição', price: '19.9', imageUrl: '/assets/products/teste.png' });
assert.equal(created.status, 200);
assert.equal(calls.filter(call => call.table === 'produtos' && call.operation === 'insert').at(-1).value.display_order, 6);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 7, name: 'Teste', imageUrl: 'https://project.supabase.co/storage/v1/object/public/receitas/products/x.png' })).status, 200);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 'abc', name: 'Teste' })).status, 400);
// Quantidades e sabores: preço por quantidade, sabores só do catálogo, preço da vitrine = menor preço.
const lastProductWrite = () => calls.filter(call => call.table === 'produtos' && ['insert', 'update'].includes(call.operation)).at(-1).value;
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 7, name: 'Creatina', options: { sizes: [{ label: '200 g', price: 59.9 }, { label: '200 G', price: 60 }] } })).status, 400);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 7, name: 'Creatina', options: { sizes: [{ label: '200 g', price: -1 }] } })).status, 400);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 7, name: 'Creatina', options: 'x' })).status, 400);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 7, name: 'Creatina', price: 1, options: { sizes: [{ label: '150 g', price: '' }, { label: '200 g', price: '59.9' }, { label: '300 g', price: 89.9 }], flavors: ['morango', 'inventado', 'morango'], natural: true, flavor_price: '10' } })).status, 200);
const savedOptions = lastProductWrite();
assert.equal(savedOptions.price, 59.9);
assert.equal(JSON.stringify(savedOptions.options), JSON.stringify({ sizes: [{ id: '150-g', label: '150 g', price: null }, { id: '200-g', label: '200 g', price: 59.9 }, { id: '300-g', label: '300 g', price: 89.9 }], flavors: ['morango'], natural: true, flavor_price: 10 }));
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 7, name: 'Sem opções', price: 12 })).status, 200);
assert.equal(lastProductWrite().options, undefined);
assert.equal(lastProductWrite().price, 12);
assert.equal((await send({ action: 'flavor_save', sessionToken: 'a'.repeat(64), name: 'Natural' })).status, 400);
assert.equal((await send({ action: 'flavor_save', sessionToken: 'a'.repeat(64), name: ' ' })).status, 400);
const newFlavor = await send({ action: 'flavor_save', sessionToken: 'a'.repeat(64), name: 'Açaí com Guaraná' });
assert.equal(newFlavor.status, 200);
assert.equal(calls.filter(call => call.table === 'sabores' && call.operation === 'insert').at(-1).value.id, 'acai-com-guarana');
assert.equal((await send({ action: 'flavor_delete', sessionToken: 'a'.repeat(64), id: '../x' })).status, 400);
const flavorRemoval = await send({ action: 'flavor_delete', sessionToken: 'a'.repeat(64), id: 'chocolate' });
assert.equal(flavorRemoval.status, 200);
assert.equal(JSON.stringify(calls.filter(call => call.table === 'produtos' && call.operation === 'update').at(-1).value.options.flavors), JSON.stringify(['morango']));
assert.equal(calls.filter(call => call.table === 'sabores' && call.operation === 'delete').at(-1).filters[0][2], 'chocolate');
state.session.counter_accounts.role = 'balcao';
assert.equal((await send({ action: 'flavor_save', sessionToken: 'a'.repeat(64), name: 'Coco' })).status, 403);
state.session.counter_accounts.role = 'farmaceutico';
assert.equal((await send({ action: 'products_reorder', sessionToken: 'a'.repeat(64), ids: [3, 3] })).status, 400);
assert.equal((await send({ action: 'products_reorder', sessionToken: 'a'.repeat(64), ids: [3, 1, 2] })).status, 200);
assert.equal((await send({ action: 'product_save', sessionToken: 'a'.repeat(64), id: 7, name: 'Teste', composition: '  Composição fictícia  ', warnings: '' })).status, 200);
assert.equal(lastProductWrite().composition, 'Composição fictícia');
assert.equal(lastProductWrite().warnings, null);
assert.equal((await send({ action: 'product_active', sessionToken: 'a'.repeat(64), id: 7 })).status, 400);
assert.equal((await send({ action: 'product_active', sessionToken: 'a'.repeat(64), active: false })).status, 400);
assert.equal((await send({ action: 'product_active', sessionToken: 'a'.repeat(64), id: 7, active: 'false' })).status, 400);
assert.equal((await send({ action: 'product_active', sessionToken: 'a'.repeat(64), id: 7, active: false })).status, 200);
assert.equal(calls.filter(call => call.table === 'produtos' && call.operation === 'update').at(-1).value.is_active, false);
assert.equal(calls.filter(call => call.table === 'admin_audit_log').at(-1).value.action, 'product_active');
state.session.counter_accounts.role = 'balcao';
assert.equal((await send({ action: 'product_active', sessionToken: 'a'.repeat(64), id: 7, active: true })).status, 403);
state.session.counter_accounts.role = 'farmaceutico';
assert.equal((await send({ action: 'product_delete', sessionToken: 'a'.repeat(64), id: 7 })).status, 200);
assert.equal((await send({ action: 'product_image_upload', sessionToken: 'a'.repeat(64), extension: 'exe' })).status, 400);
assert.equal((await send({ action: 'product_image_upload', sessionToken: 'a'.repeat(64), extension: 'png' })).status, 200);
state.session.counter_accounts.role = 'balcao';
// Administradores entram em todas as áreas da equipe com o próprio e-mail (conta do site).
const sha = value => security.hashToken(value);
state.account = null; state.adminSession = null;
const adminUser = { id: '66666666-6666-4666-8666-666666666666', email: 'ThalesBX@Gmail.com', email_confirmed_at: '2026-01-01' };
state.authUsers['token-admin'] = adminUser;
state.adminRecord = { id: 1 };
const adminAuth = { authorization: 'Bearer token-admin' };
const adminLogin = await send({ action: 'login' }, adminAuth);
assert.equal(adminLogin.status, 200);
assert.equal(adminLogin.data.user.role, 'admin');
assert.equal(adminLogin.data.user.email, 'thalesbx@gmail.com');
assert.match(adminLogin.data.token, /^[A-Za-z0-9_-]{43}$/);
assert.equal(calls.filter(call => call.table === 'admins').at(-1).filters.find(item => item[1] === 'email')[2], 'thalesbx@gmail.com');
const adminInsert = calls.filter(call => call.table === 'admin_sessions' && call.operation === 'insert').at(-1);
assert.equal(adminInsert.value.token_hash, await sha(adminLogin.data.token));
assert.equal(adminInsert.value.admin_username, 'thalesbx@gmail.com');
assert.equal((await send({ action: 'login', area: 'farmaceutico' }, adminAuth)).status, 200);
// Usuário/senha antigos não entram mais em lugar nenhum.
assert.equal((await send({ action: 'login', username: 'thales', password: 'curta1' })).status, 401);
state.adminRecord = null;
const adminToken = 'c'.repeat(43);
assert.equal((await send({ action: 'session', sessionToken: adminToken })).status, 401);
state.adminSession = { admin_username: 'Thales' };
const adminSessionCheck = await send({ action: 'session', sessionToken: adminToken });
assert.equal(adminSessionCheck.status, 200);
assert.equal(adminSessionCheck.data.user.role, 'admin');
assert.equal((await send({ action: 'products_list', sessionToken: adminToken })).status, 200);
assert.equal((await send({ action: 'materials_list', sessionToken: adminToken }, {}, 'https://site-graphene.vercel.app')).status, 200);
assert.equal((await send({ action: 'material_save', material: materialFixture, sessionToken: adminToken })).status, 200);
assert.equal((await send({ action: 'material_delete', id: 5, sessionToken: adminToken })).status, 200);
assert.equal((await send({ action: 'list_orders', sessionToken: adminToken })).status, 200);
assert.equal((await send({ action: 'products_list', sessionToken: 'c'.repeat(42) })).status, 401);
assert.equal((await send({ action: 'logout', sessionToken: adminToken })).status, 200);
assert.equal(calls.filter(call => call.table === 'admin_sessions').at(-1).operation, 'delete');
state.adminSession = null;
// Login do painel admin (admin-login): limite de tentativas no servidor e senha forte.
let adminLoginHandler;
const adminContext = createContext({ Number, Array, Set, Math, Date, String, btoa, atob, crypto: webcrypto, TextEncoder, Uint8Array, URL, Request, Response, console, Deno: { env: { get: name => name === 'SITE_URL' ? 'https://www.graphenemanipulacoes.com.br' : 'https://project.supabase.co' }, serve: fn => { adminLoginHandler = fn; } } });
const adminSecurity = new SourceTextModule(stripTypeScriptTypes(readFileSync('supabase/functions/_shared/counter-security.ts', 'utf8')), { context: adminContext });
const adminHttp = new SourceTextModule(stripTypeScriptTypes(readFileSync('supabase/functions/_shared/http.ts', 'utf8')), { context: adminContext });
const adminClient = new SyntheticModule(['createClient'], function() { this.setExport('createClient', () => client); }, { context: adminContext });
const adminLoginModule = new SourceTextModule(stripTypeScriptTypes(readFileSync('supabase/functions/admin-login/index.ts', 'utf8')), { context: adminContext });
await adminLoginModule.link(specifier => specifier.includes('supabase-js') ? adminClient : specifier.includes('counter-security') ? adminSecurity : adminHttp);
await adminLoginModule.evaluate();
const panelLogin = async (headers = {}, origin = 'https://www.graphenemanipulacoes.com.br') => {
  const response = await adminLoginHandler(new Request('https://project.supabase.co/functions/v1/admin-login', { method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify({ username: 'thales', password: 'curta1' }) }));
  return { status: response.status, data: await response.json() };
};
assert.equal((await panelLogin(adminAuth, 'https://attacker.example')).status, 403);
assert.equal((await panelLogin()).status, 401); // Usuário e senha no corpo não valem.
assert.equal((await panelLogin({ authorization: 'Bearer token-invalido' })).status, 401);
state.adminRecord = null;
const notAdmin = await panelLogin({ authorization: 'Bearer token-cliente' });
assert.equal(notAdmin.status, 403);
assert.equal(notAdmin.data.error, 'not_admin');
state.adminRecord = { id: 1 };
const panelSession = await panelLogin(adminAuth);
assert.equal(panelSession.status, 200);
assert.match(panelSession.data.token, /^[A-Za-z0-9_-]{43}$/);
assert.equal(panelSession.data.user, 'thalesbx@gmail.com');
assert.equal(calls.filter(call => call.table === 'admin_sessions' && call.operation === 'insert').at(-1).value.token_hash, await sha(panelSession.data.token));
state.adminRecord = null;
const adminOrders = readFileSync('supabase/functions/admin-orders/index.ts', 'utf8');
assert.match(adminOrders, /const ensured = await ensureAuthAccount\(admin, email, password\);/);
assert.match(adminOrders, /insert\(\{ username: email, email, password: null \}\)/);
assert.doesNotMatch(adminOrders, /hashAdminPassword/);
const emailLogin = readFileSync('supabase/migrations/20261030173953_login_por_email.sql', 'utf8');
assert.match(emailLogin, /revoke all on function public\.auth_user_id_by_email\(text\) from public, anon, authenticated/);
assert.match(emailLogin, /revoke all on function public\.staff_manage_account\(text,uuid,text,text,boolean,text,text\) from public, anon, authenticated/);
assert.match(emailLogin, /grant execute on function public\.current_staff_role\(\) to authenticated/);
// Regras de frete: só administrador altera; valores validados.
const shippingWrite = () => calls.filter(call => call.table === 'loja_config' && call.operation === 'update').at(-1)?.value;
assert.equal((await send({ action: 'shipping_save', sessionToken: 'a'.repeat(64), frete: { free_min: 150 } })).status, 403);
state.adminSession = { admin_username: 'Thales' };
assert.equal((await send({ action: 'shipping_save', sessionToken: 'c'.repeat(43), frete: { free_min: -5, zones: [] } })).status, 400);
assert.equal((await send({ action: 'shipping_save', sessionToken: 'c'.repeat(43), frete: { free_min: 150, zones: [{ id: 'rj', price: 15, days_min: 5, days_max: 2 }] } })).status, 400);
assert.equal((await send({ action: 'shipping_save', sessionToken: 'c'.repeat(43), frete: { free_min: 150, zones: [{ id: 'rj', price: 2000, days_min: 1, days_max: 2 }] } })).status, 400);
assert.equal((await send({ action: 'shipping_save', sessionToken: 'c'.repeat(43), frete: { free_min: null, national_subsidy_pct: 120, zones: [] } })).status, 400);
assert.equal((await send({ action: 'shipping_save', sessionToken: 'c'.repeat(43), frete: { free_min: null, cities: [{ id: 'cabo-frio', price: 8, free_min: -10, days_min: 1, days_max: 2 }], zones: [] } })).status, 400);
const savedShipping = await send({ action: 'shipping_save', sessionToken: 'c'.repeat(43), frete: { free_min: '149.9', national_subsidy_pct: '5', local: { ranges: [['0', '99999999']] }, cities: [{ id: 'cabo-frio', price: '8', free_min: '100', days_min: 1, days_max: 2, ranges: [['00000000', '99999999']] }, { id: 'inventada', price: 1, free_min: 10, days_min: 1, days_max: 1 }], zones: [{ id: 'rj', price: '15', days_min: 1, days_max: 3 }, { id: 'inventada', price: 1, days_min: 1, days_max: 1 }] } });
assert.equal(savedShipping.status, 200);
assert.equal(shippingWrite().frete.free_min, 149.9);
assert.equal(shippingWrite().frete.national_subsidy_pct, 5);
assert.equal(shippingWrite().updated_by, 'Thales');
assert.equal(JSON.stringify(shippingWrite().frete.local.ranges), JSON.stringify([['28890000', '28979999']]));
assert.equal(JSON.stringify(shippingWrite().frete.cities.map(city => [city.id, city.price, city.free_min, city.ranges])), JSON.stringify([['cabo-frio', 8, 100, [['28900000', '28924999']]], ['macae', 19.9, 100, [['27900000', '27997999']]]]));
assert.equal(JSON.stringify(shippingWrite().frete.zones.map(zone => [zone.id, zone.price, zone.days_min, zone.days_max])), JSON.stringify([['rj', 15, 1, 3], ['sul', 29.9, 5, 9]]));
assert.equal((await send({ action: 'shipping_save', sessionToken: 'c'.repeat(43), frete: { free_min: '', zones: [] } })).status, 200);
assert.equal(shippingWrite().frete.free_min, null);
state.adminSession = null;
const frete = readFileSync('supabase/migrations/202610230002_frete.sql', 'utf8');
assert.match(frete, /grant select on public\.loja_config to anon, authenticated;/);
assert.match(frete, /raise exception 'invalid_shipping_zip'/);
assert.match(frete, /v_total := v_subtotal - v_discount \+ v_shipping;/);
// O item da entrega enviado ao Mercado Pago fica em _shared/mercado-pago.ts (providerItems), usado pela create-checkout e pela process-payment.
assert.match(readFileSync('supabase/functions/_shared/mercado-pago.ts', 'utf8'), /id: 'frete', title: 'Entrega'/);
assert.match(readFileSync('supabase/functions/create-checkout/index.ts', 'utf8'), /providerItems\(\{/);
const equipe = readFileSync('supabase/migrations/202610220001_equipe_farmaceutico.sql', 'utf8');
assert.match(equipe, /check \(role in \('balcao', 'farmaceutico'\)\)/);
assert.match(equipe, /revoke all on function public\.counter_manage_account\(text,uuid,text,text,text,boolean,text,text\) from public, anon, authenticated/);
assert.match(equipe, /\/assets\/products\//);
assert.equal((await send({ action: 'logout', sessionToken: 'a'.repeat(64) })).status, 200);
assert.equal(calls.filter(call => call.table === 'orders' || call.table === 'solicitacoes').every(call => call.operation === 'read'), true);
const migration = readFileSync('supabase/migrations/202610080001_counter_portal.sql', 'utf8');
assert.match(migration, /revoke all on public\.counter_accounts, public\.counter_sessions, public\.counter_login_limits from public, anon, authenticated/);
assert.match(migration, /auth_version = auth_version \+ 1/);
assert.equal(/expires_at/.test(migration), false);
console.log('Counter checks passed: e-mail login through Supabase Auth (staff, admin and admin panel), staff accounts by e-mail with initial passwords, shipping rules, product sizes/flavors, admin access to staff areas, staff roles (balcão/farmacêutico), pharmacist product actions, account deletion, password hashing, persistent-session storage, server authorization, account revocation, rate limiting, pagination, preparation filter, read-only access and safe document links. SQL checks are structural; production integration requires deployment.');
const checkout = readFileSync('supabase/functions/create-checkout/index.ts', 'utf8');
assert.match(checkout, /admin\.rpc\('create_checkout_order_v2'/);
assert.doesNotMatch(checkout, /admin\.rpc\([^\n]*'create_checkout_order'/, 'All checkouts must use authoritative variant + delivery pricing');
assert.match(checkout, /size: variantId\(item\?\.size\), flavor: variantId\(item\?\.flavor\)/);
const variations = readFileSync('supabase/migrations/202610230001_variacoes_produtos.sql', 'utf8');
assert.match(variations, /raise exception 'invalid_variant'/);
assert.match(variations, /grant execute on function public\.create_checkout_order_v2\(uuid, text, uuid, jsonb, jsonb, text\) to service_role/);
