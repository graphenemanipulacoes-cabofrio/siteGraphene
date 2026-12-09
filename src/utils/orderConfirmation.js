import { config, getWhatsAppUrl } from '../config';
import { money } from './commerce';
import { STORE_ADDRESS, deliveryText, formatZip } from './shipping';

// Formatação dos detalhes do pedido confirmado (tela de retorno e Minha conta).
// Só mostra dados vindos do próprio pedido; nada é inventado quando algum campo falta.
export const orderNumber = id => String(id || '').slice(-8).toUpperCase();

export const orderVariantText = variant => {
    if (!variant || typeof variant !== 'object') return '';
    return [variant.size_label || variant.sizeLabel, variant.flavor_label || variant.flavorLabel]
        .map(part => String(part || '').trim())
        .filter(Boolean)
        .join(' · ');
};

export function paymentMethodLabel(order) {
    const raw = String(order?.payment_method || '').toLowerCase();
    const methodId = String(order?.payment_details?.method_id || '').toLowerCase();
    const installments = Number(order?.payment_details?.installments || 0);
    if (raw === 'pix' || methodId === 'pix' || raw === 'bank_transfer') return 'Pix';
    if (raw === 'credit_card' || raw === 'card') {
        if (Number.isInteger(installments) && installments > 1) return `Cartão de crédito em ${installments}x`;
        return 'Cartão de crédito à vista';
    }
    if (raw === 'debit_card') return 'Cartão de débito';
    if (raw === 'ticket' || methodId === 'bolbradesco') return 'Boleto';
    return 'Mercado Pago';
}

export function formatOrderDateTime(iso) {
    if (!iso) return '';
    const time = Date.parse(String(iso));
    if (!Number.isFinite(time)) return '';
    const date = new Date(time);
    const day = date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const hour = date.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
    return `${day} às ${hour}`;
}

export function shippingPriceLabel(order) {
    const delivery = order?.shipping_address?.delivery;
    if (delivery?.local) return 'A combinar';
    const amount = Number(order?.shipping_amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) return 'Grátis';
    return money(amount);
}

export function formatOrderAddress(shipping) {
    if (!shipping || typeof shipping !== 'object') return null;
    const streetRaw = String(shipping.address || '').trim();
    const number = String(shipping.number || '').trim();
    const complement = String(shipping.complement || '').trim();
    const neighborhood = String(shipping.neighborhood || '').trim();
    const city = String(shipping.city || '').trim();
    const state = String(shipping.state || '').trim();
    // shipping.address no banco costuma juntar "Rua, Bairro — Cidade/UF"; separa a rua se o bairro já estiver separado.
    const street = neighborhood && streetRaw.includes(',') ? streetRaw.split(',')[0].trim() : streetRaw;
    const line1 = [street, number].filter(Boolean).join(', ') + (complement ? ` · ${complement}` : '');
    const cityState = [city, state].filter(Boolean).join('/');
    const line2 = [neighborhood, cityState].filter(Boolean).join(' · ');
    const zip = shipping.zip ? `CEP ${formatZip(shipping.zip)}` : '';
    const contact = [zip, String(shipping.phone || '').trim()].filter(Boolean).join(' · ');
    return {
        name: String(shipping.name || '').trim(),
        line1: line1.trim(),
        line2: line2.trim(),
        contact,
        delivery: deliveryText(shipping.delivery),
        local: Boolean(shipping.delivery?.local),
        pickupAddress: shipping.delivery?.pickup_address || (shipping.delivery?.local ? STORE_ADDRESS : null),
        storeAddress: STORE_ADDRESS,
    };
}

export function orderNextSteps(order) {
    const delivery = order?.shipping_address?.delivery;
    const local = Boolean(delivery?.local);
    const hasDays = Number(delivery?.days_min) > 0 && Number(delivery?.days_max) > 0;
    const deliveryStep = local
        ? `Como a entrega é na Região dos Lagos, combinamos pelo WhatsApp o envio por motoboy ou a retirada na loja (${STORE_ADDRESS}).`
        : hasDays
            ? `Assim que o pedido for postado, o código de rastreio aparece em Minha conta. O prazo estimado de transporte é de ${delivery.days_min} a ${delivery.days_max} dias úteis após a postagem.`
            : 'Assim que o pedido for postado, o código de rastreio aparece em Minha conta.';
    return [
        'Nossa equipe farmacêutica recebeu seu pedido e vai iniciar a separação ou manipulação.',
        deliveryStep,
        'Você acompanha cada etapa em Minha conta ou falando com a farmácia pelo WhatsApp.',
    ];
}

// Mensagem de WhatsApp sem citar nomes de produtos (privacidade / LGPD).
export function orderWhatsAppUrl(order, { paid = true } = {}) {
    const code = orderNumber(order?.id);
    if (!code) return getWhatsAppUrl(config.WHATSAPP_MESSAGES.contact);
    const message = paid
        ? `Olá! Confirmei o pedido #${code} no site da Graphène e gostaria de acompanhar a entrega.`
        : `Olá! Preciso de ajuda com o pedido #${code} no site da Graphène.`;
    return getWhatsAppUrl(message);
}

export function orderItemsBrief(items) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return '';
    const totalUnits = list.reduce((sum, item) => sum + Math.max(1, Number(item?.quantity) || 1), 0);
    const names = list.slice(0, 2).map(item => String(item?.product_name || '').trim()).filter(Boolean);
    const extra = list.length > 2 ? ` e +${list.length - 2}` : '';
    const unitLabel = totalUnits === 1 ? '1 item' : `${totalUnits} itens`;
    return names.length ? `${unitLabel} · ${names.join(', ')}${extra}` : unitLabel;
}
