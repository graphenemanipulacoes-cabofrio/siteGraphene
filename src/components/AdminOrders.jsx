import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, LoaderCircle, RefreshCw, RotateCcw, Search, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { getSession } from '../utils/security';
import { safeLink } from '../utils/counter';
import { canRefund, refundErrorMessage } from '../utils/refund';
import { browserNotificationState } from '../utils/orderAlerts';
import { orderCancellation } from '../utils/orderCancellation';
import '../styles/admin-orders.css';
import { toast } from 'sonner';

const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateTime = value => value ? new Date(value).toLocaleString('pt-BR') : '—';
const statusMap = {
    awaiting_payment: 'Aguardando pagamento', paid: 'Pago', processing: 'Em preparação',
    shipped: 'Enviado', delivered: 'Entregue', cancelled: 'Cancelado'
};
const statusTone = {
    awaiting_payment: 'is-warn', paid: 'is-info', processing: 'is-info', shipped: 'is-info', delivered: 'is-ok', cancelled: 'is-bad'
};
const paymentMap = { pending: 'Pendente', paid: 'Confirmado', failed: 'Falhou', refunded: 'Estornado' };
// Tentativas de pagamento do pedido (payment_attempts, lidas pela admin-orders).
const attemptMethod = { card: 'Cartão', pix: 'Pix', other: 'Mercado Pago' };
const attemptStatus = {
    creating: 'Criando', pending: 'Aguardando pagamento', in_process: 'Em análise', authorized: 'Autorizado', approved: 'Aprovado',
    rejected: 'Recusado', cancelled: 'Cancelado', in_mediation: 'Em reclamação', refunded: 'Estornado', charged_back: 'Contestado', error: 'Erro ao criar',
};
const reconcileMessages = {
    provider_not_configured: 'A conexão com o Mercado Pago não está configurada.',
    payment_provider_unavailable: 'O Mercado Pago não respondeu. Tente de novo em instantes.',
    order_not_found: 'Pedido não encontrado.',
};
const statusOptions = Object.entries(statusMap);
// Cancelamento pedido pelo cliente em Minha conta (função order-cancel).
const cancelStatusMap = { refunding: 'Reembolso em andamento', review: 'Para analisar', refunded: 'Reembolsado', declined: 'Recusado' };
const isOpenCancellation = cancellation => ['review', 'refunding'].includes(cancellation?.status);
const declineMessages = {
    answer_required: 'Escreva uma resposta para o cliente (pelo menos 10 letras).',
    cancellation_not_open: 'Este pedido de cancelamento já foi resolvido. Atualize a lista.',
};

const AdminOrders = ({ onUnauthorized, focusOrderId = '', onFocusHandled, refreshSignal = 0, emailConfigured = null, onOrdersChanged }) => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState('');
    const [expanded, setExpanded] = useState('');
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const [drafts, setDrafts] = useState({});
    // Estorno: só um pedido por vez fica com a confirmação aberta.
    const [refund, setRefund] = useState({ orderId: '', reason: '', confirmed: false, busy: false });
    const [reconciling, setReconciling] = useState('');
    const [notifyState, setNotifyState] = useState(() => browserNotificationState());
    const [decline, setDecline] = useState({ orderId: '', answer: '', busy: false });

    const invoke = useCallback(async body => {
        const session = getSession();
        if (!session?.token) {
            onUnauthorized();
            return { error: true };
        }
        const result = await supabase.functions.invoke('admin-orders', {
            body,
            headers: { 'x-admin-token': session.token }
        });
        if (result.error || result.data?.error === 'unauthorized') {
            // Resposta de erro (4xx/5xx): o código vem no corpo, que o supabase-js guarda em error.context.
            let code = result.data?.error;
            if (!code && result.error?.context?.json) {
                try { code = (await result.error.context.json())?.error; } catch { /* Resposta sem JSON. */ }
            }
            if (code === 'unauthorized') onUnauthorized();
            return { error: code || result.error };
        }
        return result;
    }, [onUnauthorized]);

    const loadOrders = useCallback(async () => {
        setLoading(true);
        const { data, error } = await invoke({ action: 'list' });
        if (error) toast.error('Não foi possível carregar os pedidos.');
        else setOrders(data.orders || []);
        setLoading(false);
    }, [invoke]);

    useEffect(() => {
        const timer = window.setTimeout(loadOrders, 0);
        return () => window.clearTimeout(timer);
    }, [loadOrders, refreshSignal]);

    useEffect(() => {
        if (!focusOrderId || !orders.length) return;
        const target = orders.find(order => order.id === focusOrderId);
        if (!target) return;
        const timer = window.setTimeout(() => {
            setFilter('all');
            setSearch('');
            setExpanded(target.id);
            setDrafts(current => current[target.id] ? current : ({ ...current, [target.id]: {
                status: target.status, carrier: target.carrier || '', trackingCode: target.tracking_code || '',
                invoiceNumber: target.invoice_number || '', invoiceUrl: target.invoice_url || '', adminNotes: target.admin_notes || ''
            }}));
            onFocusHandled?.();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [focusOrderId, orders, onFocusHandled]);

    const enableDeviceAlerts = async () => {
        if (typeof window === 'undefined' || typeof window.Notification === 'undefined') return;
        try {
            const result = await window.Notification.requestPermission();
            setNotifyState(result);
            if (result === 'granted') toast.success('Avisos de novos pedidos pagos ativados neste aparelho.');
            else if (result === 'denied') toast.error('As notificações estão bloqueadas no navegador. Libere nas configurações do site.');
        } catch {
            toast.error('Não foi possível ativar as notificações neste navegador.');
        }
    };

    const openOrder = order => {
        setExpanded(current => current === order.id ? '' : order.id);
        setDrafts(current => current[order.id] ? current : ({ ...current, [order.id]: {
            status: order.status, carrier: order.carrier || '', trackingCode: order.tracking_code || '',
            invoiceNumber: order.invoice_number || '', invoiceUrl: order.invoice_url || '', adminNotes: order.admin_notes || ''
        }}));
    };

    const setDraft = (id, field, value) => setDrafts(current => ({ ...current, [id]: { ...current[id], [field]: value } }));

    const saveOrder = async order => {
        const draft = drafts[order.id];
        setSaving(order.id);
        const { data, error } = await invoke({ action: 'update', orderId: order.id, ...draft });
        setSaving('');
        if (error) {
            const messages = {
                payment_not_confirmed: 'O pedido ainda não tem pagamento confirmado.',
                shipping_data_required: 'Informe a transportadora e o código de rastreio antes de marcar como enviado.',
                cancellation_in_progress: 'O cliente cancelou este pedido e o reembolso está em andamento. Não prepare nem envie.'
            };
            toast.error(messages[error] || 'Não foi possível atualizar o pedido.');
            return;
        }
        setOrders(current => current.map(item => item.id === order.id ? { ...item, ...data.order } : item));
        onOrdersChanged?.();
        toast.success('Pedido e dados logísticos atualizados.');
    };

    const openRefund = order => setRefund({ orderId: order.id, reason: '', confirmed: false, busy: false });
    const closeRefund = () => setRefund({ orderId: '', reason: '', confirmed: false, busy: false });

    const refundOrder = async order => {
        if (!refund.confirmed || refund.busy) return;
        setRefund(current => ({ ...current, busy: true }));
        const { data, error } = await invoke({ action: 'refund_order', orderId: order.id, reason: refund.reason });
        if (error) {
            setRefund(current => ({ ...current, busy: false }));
            if (error === 'already_refunded') loadOrders();
            toast.error(refundErrorMessage(typeof error === 'string' ? error : ''));
            return;
        }
        closeRefund();
        if (orderCancellation(order)) loadOrders();
        if (data?.pending) {
            toast.success('O Mercado Pago aceitou o estorno e está processando. O pedido atualiza sozinho quando terminar.');
            return;
        }
        setOrders(current => current.map(item => item.id === order.id ? { ...item, ...data.order } : item));
        setDrafts(current => ({ ...current, [order.id]: { ...current[order.id], status: data.order?.status || order.status } }));
        onOrdersChanged?.();
        toast.success(`Estorno de ${money(data.amount ?? order.total)} feito. O valor volta ao cliente pelo mesmo meio de pagamento.`);
    };

    // Recusa do cancelamento pedido pelo cliente, com resposta que ele vê em Minha conta.
    const declineCancellation = async order => {
        if (decline.busy) return;
        setDecline(current => ({ ...current, busy: true }));
        const { data, error } = await invoke({ action: 'decline_cancellation', orderId: order.id, answer: decline.answer });
        if (error) {
            setDecline(current => ({ ...current, busy: false }));
            toast.error(declineMessages[error] || 'Não foi possível registrar a resposta agora.');
            if (error === 'cancellation_not_open') loadOrders();
            return;
        }
        setDecline({ orderId: '', answer: '', busy: false });
        setOrders(current => current.map(item => item.id === order.id ? { ...item, order_cancellations: [data.cancellation] } : item));
        onOrdersChanged?.();
        toast.success('Resposta registrada. O cliente vê a recusa em Minha conta.');
    };

    // Busca no Mercado Pago os pagamentos do pedido e aplica cada um (reserva para um aviso perdido).
    const reconcileOrder = async order => {
        if (reconciling) return;
        setReconciling(order.id);
        try {
            const { data, error } = await invoke({ action: 'reconcile_order', orderId: order.id });
            if (error) { toast.error(reconcileMessages[error] || 'Não foi possível conferir no Mercado Pago agora. Tente de novo em instantes.'); return; }
            if (data?.order) setOrders(current => current.map(item => item.id === order.id ? { ...item, ...data.order } : item));
            const applied = Array.isArray(data?.applied) ? data.applied.length : 0;
            toast.success(applied ? `Conferido: ${applied} pagamento(s) do Mercado Pago aplicados ao pedido.` : 'Conferido: o Mercado Pago não tem pagamento para este pedido.');
            if (applied) { loadOrders(); onOrdersChanged?.(); }
        } catch {
            toast.error('Não foi possível conferir no Mercado Pago agora. Tente de novo em instantes.');
        } finally {
            setReconciling('');
        }
    };

    const visibleOrders = useMemo(() => {
        const term = search.trim().toLowerCase();
        return orders.filter(order => {
            const address = order.shipping_address || {};
            const matchesFilter = filter === 'all' || (filter === 'cancel_requests' ? isOpenCancellation(orderCancellation(order)) : order.status === filter);
            const haystack = `${order.id} ${order.customer_email} ${order.customer_document || ''} ${address.name || ''} ${address.phone || ''} ${address.address || ''}`.toLowerCase();
            return matchesFilter && (!term || haystack.includes(term));
        });
    }, [orders, search, filter]);

    const summary = useMemo(() => ({
        paid: orders.filter(order => order.payment_status === 'paid').length,
        waitingPrep: orders.filter(order => order.payment_status === 'paid' && order.status === 'paid').length,
        preparation: orders.filter(order => order.status === 'paid' || order.status === 'processing').length,
        shipped: orders.filter(order => order.status === 'shipped').length,
        openCancellations: orders.filter(order => isOpenCancellation(orderCancellation(order))).length,
        total: orders.length
    }), [orders]);

    return <section className="admin-orders">
        {summary.openCancellations > 0 && <div className="gx-note is-bad" role="status">
            <div>
                <strong>{summary.openCancellations === 1 ? '1 pedido de cancelamento do cliente para resolver' : `${summary.openCancellations} pedidos de cancelamento do cliente para resolver`}</strong>
                <span>O cliente tem direito de desistir em até 7 dias depois de receber (art. 49 do CDC). Responda logo: estorne ou recuse com uma resposta.</span>
            </div>
            <div className="order-alerts-actions">
                {filter !== 'cancel_requests' && <button type="button" className="gx-btn gx-btn-primary gx-btn-sm" onClick={() => setFilter('cancel_requests')}>Ver cancelamentos</button>}
            </div>
        </div>}

        {(summary.waitingPrep > 0 || notifyState === 'default' || emailConfigured === false) && <div className="gx-note" role="status">
            <div>
                <strong>{summary.waitingPrep > 0 ? `${summary.waitingPrep} ${summary.waitingPrep === 1 ? 'pedido pago aguardando início do preparo' : 'pedidos pagos aguardando início do preparo'}` : 'Avisos de novos pedidos pagos'}</strong>
                <span>{emailConfigured === false ? 'O painel avisa na tela a cada 30 s. Para enviar e-mail automático ao cliente e à equipe, falta configurar o Resend nos segredos do Supabase.' : 'Novos pedidos pagos aparecem aqui automaticamente com aviso sonoro.'}</span>
            </div>
            <div className="order-alerts-actions">
                {summary.waitingPrep > 0 && filter !== 'paid' && <button type="button" className="gx-btn gx-btn-primary gx-btn-sm" onClick={() => setFilter('paid')}>Ver pedidos pagos</button>}
                {notifyState === 'default' && <button type="button" className="gx-btn gx-btn-outline gx-btn-sm" onClick={enableDeviceAlerts}><Bell size={14} aria-hidden="true" /> Ativar avisos neste aparelho</button>}
            </div>
        </div>}

        <div className="gx-metrics">
            <div><strong>{summary.preparation}</strong><span>Para preparar</span></div>
            <div><strong>{summary.shipped}</strong><span>Em transporte</span></div>
            <div><strong>{summary.paid}</strong><span>Pagos</span></div>
            <div><strong>{summary.total}</strong><span>Pedidos na lista</span></div>
        </div>

        <div className="gx-toolbar">
            <label className="gx-search"><Search size={17} aria-hidden="true"/><input aria-label="Buscar pedido" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar cliente, pedido, CPF ou telefone" /></label>
            <select aria-label="Filtrar por status" value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="all">Todos os status</option>
                <option value="cancel_requests">Cancelamento pedido pelo cliente</option>
                {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="button" className="gx-btn gx-btn-outline" onClick={loadOrders} disabled={loading}><RefreshCw size={16} className={loading ? 'spin' : ''}/> Atualizar</button>
        </div>

        {loading ? <div className="gx-loading"><LoaderCircle size={16} className="spin"/> Carregando pedidos...</div> : visibleOrders.length === 0 ?
            <div className="gx-loading">Nenhum pedido encontrado.</div> :
            <div className="admin-order-list">
            <div className="order-list-head" aria-hidden="true"><span>Situação</span><span>Pedido</span><span>Cliente</span><span>Total</span><span /></div>
            {visibleOrders.map(order => {
                const address = order.shipping_address || {};
                const draft = drafts[order.id] || {};
                const isOpen = expanded === order.id;
                const cancellation = orderCancellation(order);
                return <article className={`admin-order-card ${isOpen ? 'expanded' : ''}`} key={order.id}>
                    <button type="button" className="order-card-summary" aria-expanded={isOpen} onClick={() => openOrder(order)}>
                        <span className="order-state"><span className={`gx-tag ${statusTone[order.status] || ''}`}>{statusMap[order.status] || order.status}</span>{cancellation && <em className={`order-cancel-badge cancel-${cancellation.status}`}>Cancelamento: {cancelStatusMap[cancellation.status] || cancellation.status}</em>}</span>
                        <div className="order-number"><strong>#{order.id.slice(-8).toUpperCase()}</strong><small>{dateTime(order.created_at)}</small></div>
                        <div className="order-client"><strong>{address.name || order.customer_email}</strong><small>{order.customer_email}</small></div>
                        <div className="order-payment"><strong>{money(order.total)}</strong><small className={`payment-${order.payment_status}`}>{paymentMap[order.payment_status]}</small></div>
                        {isOpen ? <ChevronUp/> : <ChevronDown/>}
                    </button>

                    {isOpen && <div className="order-detail">
                        <div className="order-info-grid">
                            <section><h3>Cliente e nota fiscal</h3>
                                <dl className="gx-facts"><div><dt>Nome</dt><dd>{address.name || '—'}</dd></div><div><dt>CPF</dt><dd>{order.customer_document || 'Não informado'}</dd></div><div><dt>E-mail</dt><dd>{order.customer_email}</dd></div><div><dt>WhatsApp</dt><dd>{address.phone || '—'}</dd></div></dl>
                            </section>
                            <section><h3>Endereço de entrega</h3>
                                <p>{address.address || '—'}, {address.number || 's/n'}{address.complement ? ` — ${address.complement}` : ''}</p>
                                <p>CEP: {address.zip || '—'}</p>
                            </section>
                            <section><h3>Pagamento</h3>
                                <dl className="gx-facts"><div><dt>Status</dt><dd>{paymentMap[order.payment_status]}</dd></div><div><dt>Pago em</dt><dd>{dateTime(order.paid_at)}</dd></div><div><dt>Meio</dt><dd>{order.payment_method || '—'}</dd></div><div><dt>Referência</dt><dd>{order.paid_payment_id || order.payment_reference || '—'}</dd></div></dl>
                                {canRefund(order) && refund.orderId !== order.id && <button type="button" className="gx-btn gx-btn-danger gx-btn-sm" onClick={() => openRefund(order)}><RotateCcw size={15}/> Estornar pagamento</button>}
                                {['pending', 'failed'].includes(order.payment_status) && <button type="button" className="gx-btn gx-btn-outline gx-btn-sm" onClick={() => reconcileOrder(order)} disabled={Boolean(reconciling)}>{reconciling === order.id ? <LoaderCircle className="spin" size={15}/> : <Search size={15}/>} Conferir no Mercado Pago</button>}
                            </section>
                        </div>

                        {cancellation && <section className={`order-cancel-request cancel-${cancellation.status}`}><h3>Cancelamento pedido pelo cliente</h3>
                            <dl className="gx-facts">
                                <div><dt>Pedido em</dt><dd>{dateTime(cancellation.requested_at)}</dd></div>
                                <div><dt>Situação</dt><dd>{cancelStatusMap[cancellation.status] || cancellation.status}</dd></div>
                                <div><dt>Tipo</dt><dd>{cancellation.mode === 'auto' ? 'Automático (antes do preparo)' : `Análise (pedido estava "${statusMap[cancellation.order_status_at_request] || cancellation.order_status_at_request}")`}</dd></div>
                                {cancellation.decided_at && <div><dt>Resolvido em</dt><dd>{dateTime(cancellation.decided_at)}{cancellation.decided_by ? ` · ${cancellation.decided_by}` : ''}</dd></div>}
                            </dl>
                            <p><strong>Motivo do cliente:</strong> {cancellation.reason || 'não informado'}</p>
                            {cancellation.refund_error && cancellation.status === 'review' && <p className="refund-hint">O reembolso automático não foi feito: {refundErrorMessage(cancellation.refund_error)}</p>}
                            {cancellation.status === 'refunding' && <p className="refund-hint">O Mercado Pago está processando o reembolso. Não prepare nem envie este pedido.</p>}
                            {cancellation.status === 'declined' && <p><strong>Resposta ao cliente:</strong> {cancellation.answer}</p>}
                            {cancellation.status === 'review' && decline.orderId !== order.id && <div className="refund-actions is-start">
                                {canRefund(order) && refund.orderId !== order.id && <button type="button" className="gx-btn gx-btn-danger" onClick={() => openRefund(order)}><RotateCcw size={15}/> Aceitar e estornar</button>}
                                <button type="button" className="gx-btn gx-btn-ghost" onClick={() => setDecline({ orderId: order.id, answer: '', busy: false })}>Recusar com resposta</button>
                            </div>}
                            {cancellation.status === 'review' && decline.orderId === order.id && <div className="order-cancel-decline">
                                <label className="gx-field"><span>Resposta ao cliente (ele vê em Minha conta)</span><textarea value={decline.answer} maxLength={500} rows={3} onChange={event => setDecline(current => ({ ...current, answer: event.target.value }))} placeholder="Ex.: o produto já foi entregue há mais de 7 dias. Fale com a gente pelo WhatsApp." /></label>
                                <div className="refund-actions">
                                    <button type="button" className="gx-btn gx-btn-ghost" onClick={() => setDecline({ orderId: '', answer: '', busy: false })} disabled={decline.busy}>Voltar</button>
                                    <button type="button" className="gx-btn gx-btn-danger" onClick={() => declineCancellation(order)} disabled={decline.busy || decline.answer.trim().length < 10}>{decline.busy ? <LoaderCircle size={16} className="spin"/> : <XCircle size={16}/>} Recusar cancelamento</button>
                                </div>
                            </div>}
                        </section>}

                        {refund.orderId === order.id && canRefund(order) && <section className="refund-panel" aria-labelledby={`refund-${order.id}`}>
                            <h3 id={`refund-${order.id}`}>Estornar {money(order.total)}</h3>
                            <p>O Mercado Pago devolve o valor total ao cliente, no mesmo meio de pagamento. Pedido ainda não preparado fica cancelado; em preparação, enviado ou entregue, mantém o andamento. A comissão de parceira que ainda não foi paga é cancelada. <strong>O estorno não pode ser desfeito.</strong></p>
                            <label className="gx-field"><span>Motivo (opcional, fica no registro de ações)</span><input value={refund.reason} maxLength={300} onChange={event => setRefund(current => ({ ...current, reason: event.target.value }))} placeholder="Desistência, produto em falta..." /></label>
                            <label className="refund-check"><input type="checkbox" checked={refund.confirmed} onChange={event => setRefund(current => ({ ...current, confirmed: event.target.checked }))} /> Confirmo o estorno de {money(order.total)} para {address.name || order.customer_email}.</label>
                            <div className="refund-actions">
                                <button type="button" className="gx-btn gx-btn-ghost" onClick={closeRefund} disabled={refund.busy}>Voltar</button>
                                <button type="button" className="gx-btn gx-btn-danger" onClick={() => refundOrder(order)} disabled={!refund.confirmed || refund.busy}>{refund.busy ? <LoaderCircle size={16} className="spin"/> : <RotateCcw size={16}/>} Confirmar estorno</button>
                            </div>
                        </section>}

                        {Array.isArray(order.payment_attempts) && order.payment_attempts.length > 0 && <section className="order-attempts"><h3>Tentativas de pagamento</h3>
                            {[...order.payment_attempts].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(attempt => <div key={attempt.id || attempt.provider_payment_id || attempt.created_at}>
                                <span>{attemptMethod[attempt.method] || 'Mercado Pago'}</span>
                                <span className={`attempt-${attempt.status}`}>{attemptStatus[attempt.status] || 'Situação não informada'}{attempt.provider_payment_id && attempt.provider_payment_id === order.paid_payment_id ? ' · pagou o pedido' : ''}</span>
                                <span>{attempt.provider_payment_id ? `Nº ${attempt.provider_payment_id}` : 'Sem número no Mercado Pago'}</span>
                                <small>{dateTime(attempt.created_at)}</small>
                            </div>)}
                        </section>}

                        <section className="order-products"><h3>Produtos para separação</h3>
                            {(order.order_items || []).map(item => <div key={item.id}><span><b>{item.quantity}×</b> {item.product_name}</span><span>{money(item.unit_price)} un.</span><strong>{money(Number(item.unit_price) * item.quantity)}</strong></div>)}
                            <div className="order-products-total"><span>Total do pedido</span><strong>{money(order.total)}</strong></div>
                        </section>

                        <section className="logistics-form"><h3>Logística e documentação</h3>
                            <div className="logistics-grid">
                                <label className="gx-field"><span>Status do pedido</span><select value={draft.status || order.status} onChange={event => setDraft(order.id, 'status', event.target.value)}>{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                                    {(draft.status || order.status) === 'cancelled' && order.payment_status === 'paid' && <small className="refund-hint">Cancelar não devolve o dinheiro.{canRefund(order) ? ' Para devolver, use Estornar pagamento.' : ' Faça o estorno pelo Mercado Pago.'}</small>}</label>
                                <label className="gx-field"><span>Transportadora</span><input value={draft.carrier || ''} onChange={event => setDraft(order.id, 'carrier', event.target.value)} placeholder="Correios, Jadlog..." /></label>
                                <label className="gx-field"><span>Código de rastreio</span><input value={draft.trackingCode || ''} onChange={event => setDraft(order.id, 'trackingCode', event.target.value)} placeholder="Código do envio" /></label>
                                <label className="gx-field"><span>Número da nota fiscal</span><input value={draft.invoiceNumber || ''} onChange={event => setDraft(order.id, 'invoiceNumber', event.target.value)} placeholder="NF-e 000123" /></label>
                                <label className="gx-field span-2"><span>Link da nota fiscal</span><input type="url" value={draft.invoiceUrl || ''} onChange={event => setDraft(order.id, 'invoiceUrl', event.target.value)} placeholder="https://..." /></label>
                                <label className="gx-field span-3"><span>Observações internas</span><textarea value={draft.adminNotes || ''} onChange={event => setDraft(order.id, 'adminNotes', event.target.value)} rows="3" placeholder="Separação, embalagem, contato com cliente..." /></label>
                            </div>
                            <div className="logistics-actions">
                                {safeLink(draft.invoiceUrl) && <a className="gx-btn gx-btn-outline" href={safeLink(draft.invoiceUrl)} target="_blank" rel="noreferrer"><ExternalLink size={16}/> Abrir nota</a>}
                                <button type="button" className="gx-btn gx-btn-primary" onClick={() => saveOrder(order)} disabled={saving === order.id}>{saving === order.id ? <LoaderCircle size={16} className="spin"/> : <CheckCircle2 size={16}/>} Salvar andamento</button>
                            </div>
                        </section>
                    </div>}
                </article>;
            })}</div>}
    </section>;
};

export default AdminOrders;
