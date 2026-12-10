import { money } from './commerce';
import { orderNumber, paymentMethodLabel } from './orderConfirmation';

// Controle de novos pedidos pagos no painel Admin: só dispara aviso para pedidos que entraram
// depois da abertura do painel (na primeira leitura só atualiza o contador).
export function diffNewPaidOrders(knownIds, latestOrders) {
    const list = Array.isArray(latestOrders) ? latestOrders.filter(order => order && order.id) : [];
    const currentIds = list.map(order => String(order.id));
    if (knownIds === null) {
        return { nextIds: new Set(currentIds), added: [] };
    }
    const added = list.filter(order => !knownIds.has(String(order.id)));
    const merged = [...knownIds, ...currentIds];
    const nextIds = new Set(merged.length > 200 ? merged.slice(-200) : merged);
    return { nextIds, added };
}

export function paidOrderAlertText(order) {
    const code = orderNumber(order?.id);
    const firstName = String(order?.customer_name || '').trim().split(/\s+/)[0] || '';
    const details = [money(order?.total), paymentMethodLabel(order), firstName].filter(Boolean).join(' · ');
    return {
        title: `Novo pedido pago #${code}`,
        description: details,
    };
}

// Cancelamento pedido pelo cliente (paid_orders_summary.cancellations): avisa pedido novo para analisar,
// estorno automático em andamento ou feito. A chave inclui a situação para avisar também quando um
// estorno automático falha e o pedido passa para análise. Recusa e estorno feito pela farmácia não avisam.
export const cancellationAlertKey = item => `${item?.id}:${item?.status}`;
export function cancellationAlertItems(cancellations) {
    return (Array.isArray(cancellations) ? cancellations : [])
        .filter(item => item && item.id && (['review', 'refunding'].includes(item.status) || (item.status === 'refunded' && item.mode === 'auto')))
        .map(item => ({ ...item, id: cancellationAlertKey(item), orderId: item.id }));
}
export function cancellationAlertText(item) {
    const code = orderNumber(item?.orderId);
    const firstName = String(item?.customer_name || '').trim().split(/\s+/)[0] || '';
    const description = [money(item?.total), firstName].filter(Boolean).join(' · ');
    if (item?.status === 'review') return { title: `Pedido de cancelamento #${code} para analisar`, description };
    if (item?.status === 'refunding') return { title: `Cliente cancelou o pedido #${code}`, description: `${description} · reembolso em andamento, não prepare` };
    return { title: `Cliente cancelou o pedido #${code}`, description: `${description} · reembolso automático feito` };
}

export function browserNotificationState() {
    if (typeof window === 'undefined' || typeof window.Notification === 'undefined') return 'unsupported';
    return window.Notification.permission || 'default';
}

export function playOrderAlertChime() {
    try {
        if (typeof window === 'undefined') return;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const tone = (freq, start, duration) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + duration + 0.02);
        };
        tone(880, now, 0.16);
        tone(1174.66, now + 0.14, 0.24);
        window.setTimeout(() => { ctx.close().catch(() => {}); }, 600);
    } catch { /* Som opcional: navegadores podem bloquear antes do primeiro clique. */ }
}
