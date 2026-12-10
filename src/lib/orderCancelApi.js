import { supabase } from './supabaseClient';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class CancelError extends Error {
    constructor(code) {
        super(code);
        this.name = 'CancelError';
        this.code = typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? code : 'internal_error';
    }
}

// Pede o cancelamento do pedido (função order-cancel), com a sessão do próprio cliente.
// Resposta: { mode: 'auto' | 'review', status: 'refunded' | 'refunding' | 'review' | 'declined', refundError?, pending? }.
export async function requestOrderCancellation(orderId, reason = '', { expectedUserId } = {}) {
    if (!uuidPattern.test(orderId || '')) throw new CancelError('invalid_request');
    let session;
    try {
        const { data } = await supabase.auth.getSession();
        session = data?.session;
    } catch {
        throw new CancelError('network_error');
    }
    if (!session?.access_token || (expectedUserId && session.user?.id !== expectedUserId)) throw new CancelError('authentication_required');
    let result;
    try {
        result = await supabase.functions.invoke('order-cancel', {
            body: { action: 'request', orderId, reason: String(reason || '').slice(0, 500) },
            headers: { Authorization: `Bearer ${session.access_token}` },
        });
    } catch {
        throw new CancelError('network_error');
    }
    const { data, error } = result || {};
    if (error || data?.error) {
        let code = data?.error;
        if (!code && typeof error?.context?.clone === 'function') {
            try { code = (await error.context.clone().json())?.error; } catch { /* Resposta sem JSON. */ }
        }
        if (Number(error?.context?.status) === 401) code = 'authentication_required';
        throw new CancelError(code || 'internal_error');
    }
    if (!data || data.orderId !== orderId || !['auto', 'review'].includes(data.mode)) throw new CancelError('internal_error');
    return data;
}
