// Prazo dos orçamentos: limpeza automática, marca "Virou pedido" e telas, com banco e arquivos simulados.
// Uso: node --experimental-vm-modules scripts/verify-request-retention.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { SourceTextModule, SyntheticModule, createContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { becameOrder, deletesSoon, hasRetention, retentionText } from '../src/utils/requestRetention.js';

const DAY = 86_400_000;
const at = days => new Date(Date.now() + days * DAY).toISOString();
const file = digit => `intake/${String(digit).repeat(8)}-1111-4111-8111-111111111111.pdf`;
const publicUrl = 'https://project.supabase.co/storage/v1/object/public/receitas/1766000000000_abc123.jpg';

// Banco em memória que aplica os filtros de verdade: o teste falha se a função esquecer um deles.
const db = { rows: [], audit: [], storage: new Set(), rate: true, failFiles: false };
class Query {
  constructor(table) { this.table = table; this.filters = []; this.operation = 'read'; }
  select() { return this; }
  eq(key, value) { this.filters.push(row => String(row[key]) === String(value)); return this; }
  is(key, value) { this.filters.push(row => (row[key] ?? null) === value); return this; }
  lte(key, value) { this.filters.push(row => row[key] <= value); return this; }
  order(key) { this.sort = key; return this; }
  limit(count) { this.max = count; return this; }
  update(value) { this.operation = 'update'; this.value = value; return this; }
  delete() { this.operation = 'delete'; return this; }
  insert(value) { this.operation = 'insert'; this.value = value; return this; }
  maybeSingle() { this.isSingle = true; return this; }
  result() {
    if (this.table === 'admin_audit_log') { db.audit.push(this.value); return { data: null, error: null }; }
    assert.equal(this.table, 'solicitacoes');
    let found = db.rows.filter(row => this.filters.every(test => test(row)));
    if (this.sort) found = [...found].sort((a, b) => a[this.sort] < b[this.sort] ? -1 : 1);
    if (this.max) found = found.slice(0, this.max);
    if (this.operation === 'update') found.forEach(row => Object.assign(row, this.value));
    if (this.operation === 'delete') { assert.ok(this.filters.length, 'nunca apagar sem filtro'); db.rows = db.rows.filter(row => !found.includes(row)); }
    return { data: this.isSingle ? found[0] || null : found, error: null };
  }
  then(resolve, reject) { return Promise.resolve(this.result()).then(resolve, reject); }
}
const client = {
  from: table => new Query(table),
  rpc: async () => ({ data: db.rate, error: db.rate === null ? { message: 'off' } : null }),
  storage: { from: bucket => ({ remove: async paths => {
    assert.equal(bucket, 'receitas-privadas');
    if (db.failFiles) return { data: null, error: { message: 'storage' } };
    paths.forEach(path => db.storage.delete(path));
    return { data: [], error: null };
  } }) },
};

let handler;
const quiet = { ...console, error: () => {} };
const context = createContext({ Number, Array, Set, Math, Date, String, crypto: webcrypto, TextEncoder, Uint8Array, URL, Request, Response, console: quiet, btoa, Deno: { env: { get: () => 'https://project.supabase.co' }, serve: value => { handler = value; } } });
const load = name => new SourceTextModule(stripTypeScriptTypes(readFileSync(`supabase/functions/${name}`, 'utf8')), { context });
const security = load('_shared/counter-security.ts');
const http = load('_shared/http.ts');
const supabase = new SyntheticModule(['createClient'], function() { this.setExport('createClient', () => client); }, { context });
const main = load('limpeza-orcamentos/index.ts');
await main.link(specifier => specifier.includes('supabase-js') ? supabase : specifier.includes('counter-security') ? security : http);
await main.evaluate();
const run = async (method = 'POST') => { const response = await handler(new Request('https://project.supabase.co/functions/v1/limpeza-orcamentos', { method })); return { status: response.status, text: await response.text() }; };
const ids = () => db.rows.map(row => row.id).join();

const seed = () => {
  db.audit = [];
  db.rows = [
    { id: 1, arquivo_url: JSON.stringify([file(1), file(2)]), apagar_em: at(-1), virou_pedido_em: null, status: 'active' },
    { id: 2, arquivo_url: JSON.stringify([file(3)]), apagar_em: at(-200), virou_pedido_em: at(-300), status: 'active' },
    { id: 3, arquivo_url: JSON.stringify([file(4)]), apagar_em: at(1), virou_pedido_em: null, status: 'active' },
    { id: 4, arquivo_url: publicUrl, apagar_em: at(-5), virou_pedido_em: null, status: 'trash' },
    { id: 5, arquivo_url: '[]', apagar_em: at(-5), virou_pedido_em: null, status: 'active' },
  ];
  db.storage = new Set([file(1), file(2), file(3), file(4), 'legacy/1766000000000_abc123.jpg']);
};

// Vencido e sem marca sai com os arquivos (também o da lixeira e o do formulário antigo). O resto fica.
seed();
let answer = await run();
assert.equal(answer.status, 200);
assert.equal(answer.text, '{"ok":true}', 'a resposta não traz números nem nomes');
assert.equal(ids(), '2,3');
assert.deepEqual([...db.storage], [file(3), file(4)]);
assert.deepEqual(db.audit.map(entry => entry.target), ['4', '5', '1']);
assert.ok(db.audit.every(entry => entry.action === 'auto_delete_request' && Object.keys(entry.details).join() === 'files'), 'o registro guarda só o número');
await run();
assert.equal(ids(), '2,3', 'rodar de novo não apaga mais nada');

// Falha ao apagar o arquivo: a linha fica para a próxima tentativa e a rotina avisa.
seed(); db.failFiles = true;
answer = await run();
assert.equal(answer.status, 500);
assert.equal(ids(), '1,2,3,4');
db.failFiles = false;
assert.equal((await run()).status, 200);
assert.equal(ids(), '2,3');

// Arquivo em endereço desconhecido: não apaga a linha nem mexe em outro lugar.
seed(); db.rows = [{ id: 9, arquivo_url: 'https://attacker.example/arquivo.pdf', apagar_em: at(-1), virou_pedido_em: null }];
assert.equal((await run()).status, 500);
assert.equal(ids(), '9');

// Limites e método.
seed(); db.rate = false; assert.equal((await run()).status, 429);
db.rate = null; assert.equal((await run()).status, 503); db.rate = true;
assert.equal((await run('GET')).status, 405);
assert.equal(ids(), '1,2,3,4,5', 'recusado não apaga nada');

// Marcar e desmarcar "Virou pedido".
const { setRequestOrder } = security.namespace;
const marked = await setRequestOrder(client, '1', true, 'equipe@example.invalid');
assert.ok(marked.virou_pedido_em);
assert.equal(db.rows[0].virou_pedido_por, 'equipe@example.invalid');
assert.equal(db.audit.at(-1).action, 'request_is_order');
await run();
assert.ok(ids().startsWith('1,'), 'marcado não é apagado');
await setRequestOrder(client, '1', false, 'equipe@example.invalid');
assert.equal(db.rows[0].virou_pedido_em, null);
assert.equal(db.audit.at(-1).action, 'request_not_order');
await run();
assert.equal(ids(), '2,3');
assert.equal(await setRequestOrder(client, '999', true, 'x'), null);

// Telas.
assert.equal(hasRetention({}), false, 'servidor sem o prazo: a tela não mostra nada');
assert.equal(becameOrder({ virou_pedido_em: at(-1) }), true);
assert.equal(deletesSoon({ apagar_em: at(29) }), true);
assert.equal(deletesSoon({ apagar_em: at(31) }), false);
assert.equal(deletesSoon({ apagar_em: at(5), virou_pedido_em: at(-1) }), false);
assert.match(retentionText({ apagar_em: '2027-06-22T15:00:00Z' }), /apagado com os arquivos em 22\/06\/2027/);
for (const page of ['src/pages/Admin.jsx', 'src/pages/CounterPage.jsx']) assert.match(readFileSync(page, 'utf8'), /action: 'request_order'/, page);

// Prazo gravado no banco.
assert.match(readFileSync('supabase/migrations/202612220001_prazo_dos_orcamentos.sql', 'utf8'), /set default \(now\(\) \+ interval '6 months'\)/);

console.log('Request retention checks passed: only expired and unmarked requests are deleted, files go first, failures keep the row, "Virou pedido" keeps it, public answer without data. No real data touched.');
