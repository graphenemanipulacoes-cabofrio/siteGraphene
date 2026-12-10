// Cancelamento pedido pelo cliente em Minha conta. Só decide o que a tela mostra: a regra que vale é a da
// RPC request_order_cancellation (migração cancelamento_pelo_cliente), chamada pela função order-cancel.
//   'auto'   = pago, a farmácia ainda não começou o preparo, pago há até 7 dias: reembolso na hora;
//   'review' = em preparação, enviado, "Pago" há mais de 7 dias ou entregue há até 7 dias: a farmácia analisa.
export const CANCEL_WINDOW_DAYS = 7;
const dayMs = 86_400_000;

// Pedido de cancelamento do pedido (o Supabase devolve objeto ou lista, conforme a relação).
export const orderCancellation = order => {
    const value = order?.order_cancellations;
    return (Array.isArray(value) ? value[0] : value) || null;
};

const withinWindow = (value, now) => {
    const time = Date.parse(value || '');
    return Number.isFinite(time) && now - time <= CANCEL_WINDOW_DAYS * dayMs;
};

export function cancellationMode(order, now = Date.now()) {
    if (!order || orderCancellation(order)) return null;
    if (order.payment_status !== 'paid' || order.status === 'cancelled') return null;
    if (order.status === 'paid' && withinWindow(order.paid_at || order.created_at, now)) return 'auto';
    if (['paid', 'processing', 'shipped'].includes(order.status)) return 'review';
    if (order.status === 'delivered' && withinWindow(order.delivered_at || order.updated_at, now)) return 'review';
    return null;
}

// Situação do cancelamento para o cliente.
export function cancellationStatusText(cancellation, order) {
    if (!cancellation) return '';
    const date = cancellation.requested_at ? new Date(cancellation.requested_at).toLocaleDateString('pt-BR') : '';
    const asked = date ? `Cancelamento pedido em ${date}` : 'Cancelamento pedido';
    if (cancellation.status === 'refunded' || order?.payment_status === 'refunded') {
        return `${asked}. Reembolso feito pelo mesmo meio de pagamento.`;
    }
    if (cancellation.status === 'refunding') return `${asked}. Reembolso em processamento no Mercado Pago.`;
    if (cancellation.status === 'declined') return `${asked}. A farmácia respondeu: ${cancellation.answer || 'fale com o atendimento.'}`;
    return `${asked}. Em análise pela farmácia. A resposta aparece aqui.`;
}

export const cancelMessages = {
    authentication_required: 'Sua sessão expirou. Entre de novo para cancelar.',
    order_not_found: 'Não encontramos este pedido na sua conta.',
    already_cancelled: 'Este pedido já está cancelado.',
    not_paid: 'Este pedido não tem pagamento confirmado. Se não pagar, ele não segue.',
    deadline_passed: 'O prazo de 7 dias depois da entrega já passou. Fale com o atendimento pelo WhatsApp.',
    too_many_requests: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.',
};
export const cancelErrorMessage = code => cancelMessages[code] || 'Não foi possível pedir o cancelamento agora. Tente de novo em instantes ou fale com o atendimento.';
