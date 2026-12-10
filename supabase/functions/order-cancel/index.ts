import { createClient } from 'npm:@supabase/supabase-js@2';
import { allowedOrigin, json } from '../_shared/http.ts';
import { logAdminAction, takeRateLimit, uuidPattern } from '../_shared/counter-security.ts';
import { mpPaymentIdPattern, mpRefunder } from '../_shared/mercado-pago.ts';

// Cancelamento pedido pelo cliente em Minha conta (direito de arrependimento, art. 49 do CDC, e Decreto 7.962/2013).
// As regras ficam na RPC request_order_cancellation (migração cancelamento_pelo_cliente):
//   'auto'   = pedido pago que a farmácia ainda não começou a preparar, pago há até 7 dias: estorno total na hora;
//   'review' = em preparação, enviado ou entregue há até 7 dias: vai para a farmácia (Admin › Pedidos).
// O estorno usa o mesmo mpRefunder do painel (mesma chave de repetição: nunca devolve duas vezes).
// Se o Mercado Pago recusar ou não responder, o pedido vai para análise da farmácia com o motivo (refund_error).
// Logs: só requestId, etapa, id do pedido e códigos. Nunca e-mail, nome, motivo escrito pelo cliente ou corpo do Mercado Pago.
const ruleErrors: Record<string, number> = { order_not_found: 404, already_cancelled: 409, not_paid: 409, deadline_passed: 409, invalid_request: 400 };

Deno.serve(async (req: Request) => {
  const origin = allowedOrigin(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return json({}, origin ? 204 : 403, origin || undefined);
  if (!origin || req.method !== 'POST') return json({ error: 'request_not_allowed' }, 403, origin || undefined);
  const requestId = crypto.randomUUID();
  let stage = 'configuration';
  const fail = (error: string, status: number) => json({ error, requestId }, status, origin);
  const log = (event: string, details: Record<string, unknown> = {}) => console.error(event, { requestId, stage, ...details });
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    if (!supabaseUrl) return fail('internal_error', 503);
    stage = 'authentication';
    const authClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user?.id) return fail('authentication_required', 401);

    stage = 'validation';
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.action !== 'request') return fail('invalid_request', 400);
    const orderId = String(body.orderId ?? '');
    if (!uuidPattern.test(orderId)) return fail('invalid_request', 400);
    const reason = typeof body.reason === 'string' ? body.reason.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500) : '';
    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });

    stage = 'rate_limit';
    const allowed = await takeRateLimit(admin, 'order_cancel', user.id, 10, 3600);
    if (allowed === null) return fail('internal_error', 503);
    if (!allowed) return fail('too_many_requests', 429);

    stage = 'request';
    const { data: request, error: requestError } = await admin.rpc('request_order_cancellation', { p_order_id: orderId, p_customer_id: user.id, p_reason: reason });
    if (requestError || !request) {
      const code = String(requestError?.message || '');
      if (Object.hasOwn(ruleErrors, code)) return fail(code, ruleErrors[code]);
      log('cancel_request_failed', { orderId, code: /^[a-z_]{1,40}$/.test(code) ? code : String(requestError?.code || 'empty').slice(0, 10) });
      return fail('internal_error', 500);
    }
    const reply = (status: string, extra: Record<string, unknown> = {}) => json({ orderId, mode: request.mode, status, ...extra }, 200, origin);
    // Análise da farmácia, ou pedido já resolvido: nada a estornar agora.
    if (request.mode !== 'auto' || request.status !== 'refunding') return reply(request.status);

    // Estorno automático (também retoma um estorno interrompido: a mesma chave nunca devolve duas vezes).
    stage = 'refund';
    const toReview = async (error: string) => {
      await admin.from('order_cancellations').update({ status: 'review', refund_error: error, updated_at: new Date().toISOString() })
        .eq('order_id', orderId).eq('status', 'refunding');
      log('auto_refund_to_review', { orderId, error });
      return reply('review', { refundError: true });
    };
    const token = Deno.env.get('MERCADO_PAGO_ACCESS_TOKEN') || '';
    const paymentId = String(request.paid_payment_id || '');
    if (request.payment_status === 'refunded') return reply('refunded');
    if (!token) return toReview('provider_not_configured');
    if (request.payment_provider !== 'mercado_pago' || !mpPaymentIdPattern.test(paymentId)) return toReview('payment_not_refundable');
    const actor = `cliente:${user.id}`;
    const { getPayment, refundPayment, recordRefund } = mpRefunder({ db: admin, token, actor, logAction: logAdminAction });

    // Antes de estornar: o pagamento precisa ser deste pedido e do mesmo valor.
    const current = await getPayment(paymentId);
    if (!current.ok) return toReview(current.status === 404 ? 'payment_not_found' : 'payment_provider_unavailable');
    if (String(current.data.external_reference || '') !== orderId || !(Math.abs(Number(current.data.transaction_amount) - Number(request.total)) < 0.01)) {
      return toReview('payment_mismatch');
    }
    if (!['approved', 'refunded'].includes(String(current.data.status))) return toReview('payment_not_refundable');
    if (current.data.status === 'approved') {
      const result = await refundPayment(paymentId, orderId);
      if (result.error) return toReview(result.error);
      if (result.pending) {
        await logAdminAction(admin, actor, 'customer_cancel_refund', orderId, { amount: Number(request.total), status: 'pending' });
        return reply('refunding', { pending: true });
      }
    }
    const applied = await recordRefund(paymentId);
    await logAdminAction(admin, actor, 'customer_cancel_refund', orderId, { amount: Number(request.total) });
    // O dinheiro já voltou; se o pedido não gravou agora, o aviso do Mercado Pago grava depois.
    if (!applied || applied.payment_status !== 'refunded') return reply('refunding', { pending: true });
    return reply('refunded');
  } catch {
    log('unexpected_error');
    return fail('internal_error', 500);
  }
});
