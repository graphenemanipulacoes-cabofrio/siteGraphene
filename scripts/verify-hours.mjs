// Horário oficial da Graphène (Rodrigo, 02/12/2026): seg a sex 8h–18h, sábado 9h–13h.
// Falha se o horário mudar sem querer ou se alguém escrever horário à mão fora de src/data/business.js.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { business } from '../src/data/business.js';

assert.equal(business.hours.weekdays, '08h – 18h');
assert.equal(business.hours.saturday, '09h – 13h');
assert.deepEqual(business.hours.specifications.map(s => [s.opens, s.closes]), [['08:00', '18:00'], ['09:00', '13:00']]);

const proibido = /18h30|18:30|\b(?:0?[6-9]|1[0-2])h\d{0,2}\s*(?:–|-|às|a)\s*(?:1[2-9]|2[0-2])h/i;
const erros = [];
const varrer = dir => {
    for (const nome of fs.readdirSync(dir)) {
        const p = path.join(dir, nome);
        if (fs.statSync(p).isDirectory()) { varrer(p); continue; }
        if (!/\.(jsx?|tsx?|html|json)$/.test(nome) || p.endsWith(path.join('data', 'business.js'))) continue;
        fs.readFileSync(p, 'utf8').split('\n').forEach((linha, i) => { if (proibido.test(linha)) erros.push(`${p}:${i + 1}: ${linha.trim().slice(0, 120)}`); });
    }
};
['src', 'public'].forEach(d => varrer(d));
varrer('supabase/functions');
['index.html'].forEach(f => fs.existsSync(f) && proibido.test(fs.readFileSync(f, 'utf8')) && erros.push(f));
assert.equal(erros.length, 0, `Horário escrito à mão fora de src/data/business.js:\n${erros.join('\n')}`);
console.log('Horário conferido: seg a sex 08h – 18h, sábado 09h – 13h, sem cópias à mão.');
