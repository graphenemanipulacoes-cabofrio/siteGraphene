import { cleanZip, formatZip } from './shipping';

// Dados da última compra do cliente (pedido lido pela própria conta, com RLS), para não pedir tudo de novo.
// Nada vai para o armazenamento do navegador: a leitura é sempre do pedido no banco.
const text = value => typeof value === 'string' ? value.trim() : '';
const formatCpf = digits => digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

// O pedido grava a rua como "Rua, Bairro — Cidade/UF". Devolve só a rua; sem esse formato, devolve vazio
// (o CEP preenche a rua de novo), para não repetir bairro e cidade no campo.
export function streetFrom(saved) {
    const full = text(saved?.address);
    const neighborhood = text(saved?.neighborhood);
    if (!full || !neighborhood) return '';
    const suffix = `, ${neighborhood} — ${text(saved?.city)}/${text(saved?.state)}`;
    return full.endsWith(suffix) ? full.slice(0, -suffix.length).trim() : '';
}

export function deliveryFromOrder(order) {
    const saved = order?.shipping_address;
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
    const cpf = text(order.customer_document).replace(/\D/g, '');
    const zip = cleanZip(saved.zip);
    return {
        name: text(saved.name), cpf: cpf.length === 11 ? formatCpf(cpf) : '', phone: text(saved.phone),
        zip: zip.length === 8 ? zip : '', address: streetFrom(saved), number: text(saved.number), complement: text(saved.complement),
        neighborhood: text(saved.neighborhood), city: text(saved.city), state: /^[A-Z]{2}$/.test(text(saved.state)) ? text(saved.state) : '',
    };
}

// Só preenche campos vazios, sem apagar o que a pessoa já digitou. O endereço só entra quando o CEP
// do formulário está vazio ou é o mesmo da última compra (CEP diferente = outro endereço).
export function fillEmpty(form, saved) {
    if (!saved) return { form, filled: false };
    const next = { ...form };
    let filled = false;
    const put = key => {
        if (!text(next[key]) && saved[key]) { next[key] = saved[key]; filled = true; }
    };
    ['name', 'cpf', 'phone'].forEach(put);
    const formZip = cleanZip(next.zip);
    if (saved.zip && (!formZip || formZip === saved.zip)) {
        if (!formZip) { next.zip = formatZip(saved.zip); filled = true; }
        ['address', 'number', 'complement', 'neighborhood', 'city', 'state'].forEach(put);
    }
    return { form: filled ? next : form, filled };
}
