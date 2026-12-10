import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, ChevronDown, ChevronUp, ClipboardList, CreditCard, ExternalLink, FileText, LoaderCircle, MapPin, PackageCheck, RefreshCw, RotateCcw, Search, TriangleAlert, Truck, UserRound, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { getSession } from '../utils/security';
import { safeLink } from '../utils/counter';
import { canRefund, refundErrorMessage } from '../utils/refund';
import { browserNotificationState } from '../utils/orderAlerts';
import { orderCancellation } from '../utils/orderCancellation';
import { toast } from 'sonner';

const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateTime = value => value ? new Date(value).toLocaleString('pt-BR') : '—';
const statusMap = {
    awaiting_payment: 'Aguardando pagamento', paid: 'Pago', processing: 'Em preparação',
    shipped: 'Enviado', delivered: 'Entregue', cancelled: 'Cancelado'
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
        {summary.openCancellations > 0 && <div className="order-alerts-bar is-cancel" role="status">
            <div className="order-alerts-copy">
                <XCircle size={18} aria-hidden="true" />
                <div>
                    <strong>{summary.openCancellations === 1 ? '1 pedido de cancelamento do cliente para resolver' : `${summary.openCancellations} pedidos de cancelamento do cliente para resolver`}</strong>
                    <span>O cliente tem direito de desistir em até 7 dias depois de receber (art. 49 do CDC). Responda logo: estorne ou recuse com uma resposta.</span>
                </div>
            </div>
            <div className="order-alerts-actions">
                {filter !== 'cancel_requests' && <button type="button" className="order-alert-btn is-primary" onClick={() => setFilter('cancel_requests')}>Ver cancelamentos</button>}
            </div>
        </div>}

        {(summary.waitingPrep > 0 || notifyState === 'default' || emailConfigured === false) && <div className="order-alerts-bar" role="status">
            <div className="order-alerts-copy">
                <Bell size={18} aria-hidden="true" />
                <div>
                    <strong>{summary.waitingPrep > 0 ? `${summary.waitingPrep} ${summary.waitingPrep === 1 ? 'pedido pago aguardando início do preparo' : 'pedidos pagos aguardando início do preparo'}` : 'Avisos de novos pedidos pagos'}</strong>
                    <span>{emailConfigured === false ? 'O painel avisa na tela a cada 30 s. Para enviar e-mail automático ao cliente e à equipe, falta configurar o Resend nos segredos do Supabase.' : 'Novos pedidos pagos aparecem aqui automaticamente com aviso sonoro.'}</span>
                </div>
            </div>
            <div className="order-alerts-actions">
                {summary.waitingPrep > 0 && filter !== 'paid' && <button type="button" className="order-alert-btn is-primary" onClick={() => setFilter('paid')}>Ver pedidos pagos</button>}
                {notifyState === 'default' && <button type="button" className="order-alert-btn" onClick={enableDeviceAlerts}><Bell size={14} aria-hidden="true" /> Ativar avisos neste aparelho</button>}
            </div>
        </div>}

        <div className="order-metrics">
            <article><ClipboardList/><div><strong>{summary.total}</strong><span>Pedidos</span></div></article>
            <article><CreditCard/><div><strong>{summary.paid}</strong><span>Pagos</span></div></article>
            <article><PackageCheck/><div><strong>{summary.preparation}</strong><span>Para preparar</span></div></article>
            <article><Truck/><div><strong>{summary.shipped}</strong><span>Em transporte</span></div></article>
        </div>

        <div className="order-toolbar">
            <label><Search size={17}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar cliente, pedido, CPF ou telefone" /></label>
            <select value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="all">Todos os status</option>
                <option value="cancel_requests">Cancelamento pedido pelo cliente</option>
                {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button onClick={loadOrders} disabled={loading}><RefreshCw size={16} className={loading ? 'spin' : ''}/> Atualizar</button>
        </div>

        {loading ? <div className="orders-feedback"><LoaderCircle className="spin"/> Carregando pedidos...</div> : visibleOrders.length === 0 ?
            <div className="orders-feedback"><PackageCheck/> Nenhum pedido encontrado.</div> :
            <div className="admin-order-list">{visibleOrders.map(order => {
                const address = order.shipping_address || {};
                const draft = drafts[order.id] || {};
                const isOpen = expanded === order.id;
                const cancellation = orderCancellation(order);
                return <article className={`admin-order-card ${isOpen ? 'expanded' : ''}`} key={order.id}>
                    <button className="order-card-summary" onClick={() => openOrder(order)}>
                        <span className={`order-status status-${order.status}`}>{statusMap[order.status] || order.status}{cancellation && <em className={`order-cancel-badge cancel-${cancellation.status}`}>Cancelamento: {cancelStatusMap[cancellation.status] || cancellation.status}</em>}</span>
                        <div><strong>#{order.id.slice(-8).toUpperCase()}</strong><small>{dateTime(order.created_at)}</small></div>
                        <div><strong>{address.name || order.customer_email}</strong><small>{order.customer_email}</small></div>
                        <div className="order-payment"><strong>{money(order.total)}</strong><small className={`payment-${order.payment_status}`}>{paymentMap[order.payment_status]}</small></div>
                        {isOpen ? <ChevronUp/> : <ChevronDown/>}
                    </button>

                    {isOpen && <div className="order-detail">
                        <div className="order-info-grid">
                            <section><h3><UserRound/> Cliente e nota fiscal</h3>
                                <dl><div><dt>Nome</dt><dd>{address.name || '—'}</dd></div><div><dt>CPF</dt><dd>{order.customer_document || 'Não informado'}</dd></div><div><dt>E-mail</dt><dd>{order.customer_email}</dd></div><div><dt>WhatsApp</dt><dd>{address.phone || '—'}</dd></div></dl>
                            </section>
                            <section><h3><MapPin/> Endereço de entrega</h3>
                                <p>{address.address || '—'}, {address.number || 's/n'}{address.complement ? ` — ${address.complement}` : ''}</p>
                                <p>CEP: {address.zip || '—'}</p>
                            </section>
                            <section><h3><CreditCard/> Pagamento</h3>
                                <dl><div><dt>Status</dt><dd>{paymentMap[order.payment_status]}</dd></div><div><dt>Pago em</dt><dd>{dateTime(order.paid_at)}</dd></div><div><dt>Meio</dt><dd>{order.payment_method || '—'}</dd></div><div><dt>Referência</dt><dd>{order.paid_payment_id || order.payment_reference || '—'}</dd></div></dl>
                                {canRefund(order) && refund.orderId !== order.id && <button type="button" className="refund-open" onClick={() => openRefund(order)}><RotateCcw size={15}/> Estornar pagamento</button>}
                                {['pending', 'failed'].includes(order.payment_status) && <button type="button" className="reconcile-open" onClick={() => reconcileOrder(order)} disabled={Boolean(reconciling)}>{reconciling === order.id ? <LoaderCircle className="spin" size={15}/> : <Search size={15}/>} Conferir no Mercado Pago</button>}
                            </section>
                        </div>

                        {cancellation && <section className={`order-cancel-request cancel-${cancellation.status}`}><h3><XCircle/> Cancelamento pedido pelo cliente</h3>
                            <dl>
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
                                {canRefund(order) && refund.orderId !== order.id && <button type="button" className="refund-confirm" onClick={() => openRefund(order)}><RotateCcw size={15}/> Aceitar e estornar</button>}
                                <button type="button" className="refund-back" onClick={() => setDecline({ orderId: order.id, answer: '', busy: false })}>Recusar com resposta</button>
                            </div>}
                            {cancellation.status === 'review' && decline.orderId === order.id && <div className="order-cancel-decline">
                                <label>Resposta ao cliente (ele vê em Minha conta)<textarea value={decline.answer} maxLength={500} rows={3} onChange={event => setDecline(current => ({ ...current, answer: event.target.value }))} placeholder="Ex.: o produto já foi entregue há mais de 7 dias. Fale com a gente pelo WhatsApp." /></label>
                                <div className="refund-actions">
                                    <button type="button" className="refund-back" onClick={() => setDecline({ orderId: '', answer: '', busy: false })} disabled={decline.busy}>Voltar</button>
                                    <button type="button" className="refund-confirm" onClick={() => declineCancellation(order)} disabled={decline.busy || decline.answer.trim().length < 10}>{decline.busy ? <LoaderCircle className="spin"/> : <XCircle size={16}/>} Recusar cancelamento</button>
                                </div>
                            </div>}
                        </section>}

                        {refund.orderId === order.id && canRefund(order) && <section className="refund-panel" aria-labelledby={`refund-${order.id}`}>
                            <h3 id={`refund-${order.id}`}><TriangleAlert/> Estornar {money(order.total)}</h3>
                            <p>O Mercado Pago devolve o valor total ao cliente, no mesmo meio de pagamento. Pedido ainda não preparado fica cancelado; em preparação, enviado ou entregue, mantém o andamento. A comissão de parceira que ainda não foi paga é cancelada. <strong>O estorno não pode ser desfeito.</strong></p>
                            <label>Motivo (opcional, fica no registro de ações)<input value={refund.reason} maxLength={300} onChange={event => setRefund(current => ({ ...current, reason: event.target.value }))} placeholder="Desistência, produto em falta..." /></label>
                            <label className="refund-check"><input type="checkbox" checked={refund.confirmed} onChange={event => setRefund(current => ({ ...current, confirmed: event.target.checked }))} /> Confirmo o estorno de {money(order.total)} para {address.name || order.customer_email}.</label>
                            <div className="refund-actions">
                                <button type="button" className="refund-back" onClick={closeRefund} disabled={refund.busy}>Voltar</button>
                                <button type="button" className="refund-confirm" onClick={() => refundOrder(order)} disabled={!refund.confirmed || refund.busy}>{refund.busy ? <LoaderCircle className="spin"/> : <RotateCcw size={16}/>} Confirmar estorno</button>
                            </div>
                        </section>}

                        {Array.isArray(order.payment_attempts) && order.payment_attempts.length > 0 && <section className="order-attempts"><h3><CreditCard/> Tentativas de pagamento</h3>
                            {[...order.payment_attempts].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(attempt => <div key={attempt.id || attempt.provider_payment_id || attempt.created_at}>
                                <span>{attemptMethod[attempt.method] || 'Mercado Pago'}</span>
                                <span className={`attempt-${attempt.status}`}>{attemptStatus[attempt.status] || 'Situação não informada'}{attempt.provider_payment_id && attempt.provider_payment_id === order.paid_payment_id ? ' · pagou o pedido' : ''}</span>
                                <span>{attempt.provider_payment_id ? `Nº ${attempt.provider_payment_id}` : 'Sem número no Mercado Pago'}</span>
                                <small>{dateTime(attempt.created_at)}</small>
                            </div>)}
                        </section>}

                        <section className="order-products"><h3><PackageCheck/> Produtos para separação</h3>
                            {(order.order_items || []).map(item => <div key={item.id}><span><b>{item.quantity}×</b> {item.product_name}</span><span>{money(item.unit_price)} un.</span><strong>{money(Number(item.unit_price) * item.quantity)}</strong></div>)}
                            <div className="order-products-total"><span>Total do pedido</span><strong>{money(order.total)}</strong></div>
                        </section>

                        <section className="logistics-form"><h3><Truck/> Logística e documentação</h3>
                            <div className="logistics-grid">
                                <label>Status do pedido<select value={draft.status || order.status} onChange={event => setDraft(order.id, 'status', event.target.value)}>{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                                    {(draft.status || order.status) === 'cancelled' && order.payment_status === 'paid' && <small className="refund-hint">Cancelar não devolve o dinheiro.{canRefund(order) ? ' Para devolver, use Estornar pagamento.' : ' Faça o estorno pelo Mercado Pago.'}</small>}</label>
                                <label>Transportadora<input value={draft.carrier || ''} onChange={event => setDraft(order.id, 'carrier', event.target.value)} placeholder="Correios, Jadlog..." /></label>
                                <label>Código de rastreio<input value={draft.trackingCode || ''} onChange={event => setDraft(order.id, 'trackingCode', event.target.value)} placeholder="Código do envio" /></label>
                                <label>Número da nota fiscal<input value={draft.invoiceNumber || ''} onChange={event => setDraft(order.id, 'invoiceNumber', event.target.value)} placeholder="NF-e 000123" /></label>
                                <label className="span-2">Link da nota fiscal<input type="url" value={draft.invoiceUrl || ''} onChange={event => setDraft(order.id, 'invoiceUrl', event.target.value)} placeholder="https://..." /></label>
                                <label className="span-2">Observações internas<textarea value={draft.adminNotes || ''} onChange={event => setDraft(order.id, 'adminNotes', event.target.value)} rows="3" placeholder="Separação, embalagem, contato com cliente..." /></label>
                            </div>
                            <div className="logistics-actions">
                                {safeLink(draft.invoiceUrl) && <a href={safeLink(draft.invoiceUrl)} target="_blank" rel="noreferrer"><ExternalLink size={16}/> Abrir nota</a>}
                                <button onClick={() => saveOrder(order)} disabled={saving === order.id}>{saving === order.id ? <LoaderCircle className="spin"/> : <CheckCircle2/>} Salvar andamento</button>
                            </div>
                        </section>
                    </div>}
                </article>;
            })}</div>}
        <style>{styles}</style>
    </section>;
};

const styles = `
.admin-orders{display:grid;gap:18px}.order-metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.order-metrics article{position:relative;display:flex;align-items:center;gap:13px;min-height:94px;padding:18px;border:1px solid rgba(203,213,225,.12);border-radius:15px;background:linear-gradient(145deg,rgba(22,35,52,.92),rgba(13,24,38,.92));box-shadow:0 10px 24px rgba(0,0,0,.14);overflow:hidden}.order-metrics article:after{content:'';position:absolute;right:-22px;bottom:-38px;width:92px;height:92px;border-radius:50%;background:rgba(34,199,232,.08)}.order-metrics svg{position:relative;z-index:1;box-sizing:content-box;padding:10px;border-radius:11px;color:#67dcf3;background:rgba(34,199,232,.11)}.order-metrics article:nth-child(2) svg{color:#65e7b5;background:rgba(36,211,154,.11)}.order-metrics article:nth-child(3) svg{color:#fcd36c;background:rgba(251,191,36,.1)}.order-metrics article:nth-child(4) svg{color:#a9b5ff;background:rgba(129,140,248,.11)}.order-metrics strong{display:block;font-family:var(--font-heading);font-size:1.65rem;line-height:1.1;color:#fff}.order-metrics span{display:block;margin-top:5px;font-size:.72rem;font-weight:700;color:#95a6ba}.order-toolbar{display:grid;grid-template-columns:minmax(240px,1fr) 205px auto;gap:10px;padding:10px;border:1px solid rgba(203,213,225,.1);border-radius:14px;background:rgba(13,25,40,.78)}.order-toolbar label{display:flex;align-items:center;gap:9px;padding:0 13px}.order-toolbar label,.order-toolbar select{border:1px solid rgba(203,213,225,.12);background:#0a1524;color:#f8fafc;border-radius:9px}.order-toolbar label:focus-within{border-color:rgba(103,220,243,.68);box-shadow:0 0 0 3px rgba(34,199,232,.09)}.order-toolbar input{width:100%;padding:11px 0;background:transparent;border:0;color:#fff;outline:0}.order-toolbar select{padding:0 11px}.order-toolbar button,.logistics-actions button,.logistics-actions a{display:flex;align-items:center;justify-content:center;gap:7px;cursor:pointer}.order-toolbar button{padding:0 14px;border:0;border-radius:9px;background:#22c7e8;color:#031319;font-weight:800}.orders-feedback{min-height:250px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:11px;color:#9cadbf;border:1px dashed rgba(203,213,225,.17);border-radius:15px;background:rgba(13,25,40,.45);font-size:.86rem}.orders-feedback svg{width:29px;height:29px;color:#67dcf3}.admin-order-list{display:grid;gap:11px}.admin-order-card{border:1px solid rgba(203,213,225,.11);border-radius:14px;background:linear-gradient(145deg,rgba(18,31,47,.9),rgba(10,20,33,.9));box-shadow:0 8px 22px rgba(0,0,0,.12);overflow:hidden;transition:border-color .2s,transform .2s}.admin-order-card:hover{border-color:rgba(103,220,243,.3)}.admin-order-card.expanded{border-color:rgba(34,199,232,.4)}.order-card-summary{width:100%;display:grid;grid-template-columns:132px 148px minmax(200px,1fr) 128px 24px;align-items:center;gap:16px;padding:18px 19px;text-align:left;background:transparent;color:#fff;border:0;cursor:pointer}.order-card-summary>div{display:grid;gap:4px}.order-card-summary small{font-size:.7rem;color:#8d9db0}.order-payment{text-align:right}.order-status{justify-self:start;padding:6px 10px;border-radius:999px;font-size:.66rem;font-weight:800;letter-spacing:.02em;text-align:center;background:rgba(148,163,184,.15);color:#cbd5e1}.status-paid{background:rgba(34,197,94,.15);color:#6ee7a2}.status-processing{background:rgba(56,189,248,.15);color:#7dd3fc}.status-shipped{background:rgba(99,102,241,.18);color:#b5befe}.status-delivered{background:rgba(16,185,129,.18);color:#6ee7b7}.status-cancelled{background:rgba(248,113,113,.13);color:#fca5a5}.payment-paid{color:#65e7b5!important}.payment-failed{color:#fda4af!important}.order-detail{padding:0 18px 20px;border-top:1px solid rgba(203,213,225,.1)}.order-info-grid{display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:12px;padding:18px 0}.order-info-grid section,.order-products,.logistics-form{padding:17px;border:1px solid rgba(203,213,225,.1);border-radius:12px;background:rgba(5,14,26,.38)}.order-detail h3{display:flex;align-items:center;gap:7px;font-size:.8rem;letter-spacing:.01em;margin-bottom:13px;color:#e6edf7}.order-detail h3 svg{width:17px;color:#67dcf3}.order-info-grid p{font-size:.8rem;color:#c4d0de;line-height:1.65}.order-info-grid dl{display:grid;gap:8px}.order-info-grid dl div{display:grid;grid-template-columns:74px 1fr;gap:7px}.order-info-grid dt{font-size:.68rem;color:#718298}.order-info-grid dd{font-size:.77rem;color:#e2e8f0;overflow-wrap:anywhere}.order-products{margin-bottom:12px}.order-products>div{display:grid;grid-template-columns:1fr 120px 120px;gap:12px;padding:10px 0;border-bottom:1px solid rgba(203,213,225,.07);font-size:.78rem}.order-products>div span:nth-child(2),.order-products>div strong{text-align:right}.order-products-total{font-size:.9rem!important;border:0!important;padding-top:14px!important}.logistics-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}.logistics-grid label{display:grid;gap:6px;font-size:.68rem;font-weight:700;color:#91a3b8}.logistics-grid input,.logistics-grid select,.logistics-grid textarea{padding:10px;border:1px solid rgba(203,213,225,.13);border-radius:8px;background:#0a1524;color:#f8fafc;outline:0;resize:vertical}.logistics-grid input:focus,.logistics-grid select:focus,.logistics-grid textarea:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(34,199,232,.1)}.span-2{grid-column:span 2}.logistics-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}.logistics-actions button,.logistics-actions a{border-radius:8px;padding:11px 15px;font-weight:800;font-size:.75rem}.logistics-actions button{border:0;background:#22c7e8;color:#031319}.logistics-actions a{border:1px solid rgba(203,213,225,.16);color:#cbd5e1}.spin{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:1050px){.order-metrics{grid-template-columns:repeat(2,1fr)}.order-card-summary{grid-template-columns:125px 130px 1fr 100px 20px}.order-info-grid{grid-template-columns:1fr 1fr}.order-info-grid section:last-child{grid-column:span 2}}
@media(max-width:680px){.order-metrics{gap:10px}.order-metrics article{min-height:84px;padding:13px;gap:9px}.order-metrics article svg{width:18px;height:18px;padding:8px}.order-metrics strong{font-size:1.35rem}.order-toolbar{grid-template-columns:1fr;padding:8px}.order-toolbar select,.order-toolbar button{min-height:43px}.order-card-summary{grid-template-columns:1fr auto;gap:8px 12px;padding:15px}.order-card-summary .order-status{grid-column:1}.order-card-summary>div:nth-of-type(2){grid-column:1/-1}.order-payment{grid-column:2;grid-row:1;text-align:right}.order-card-summary>svg{grid-column:2;grid-row:2}.order-info-grid{grid-template-columns:1fr}.order-info-grid section:last-child{grid-column:auto}.order-products>div{grid-template-columns:1fr auto}.order-products>div span:nth-child(2){display:none}.logistics-grid{grid-template-columns:1fr}.span-2{grid-column:auto}.logistics-actions{flex-direction:column}.logistics-actions>*{width:100%}}
.refund-open{display:inline-flex;align-items:center;gap:7px;margin-top:14px;padding:9px 12px;border:1px solid rgba(251,113,133,.35);border-radius:8px;background:rgba(251,113,133,.07);color:#fda4af;font-size:.74rem;font-weight:800;cursor:pointer}.refund-open:hover{background:rgba(251,113,133,.14)}
.refund-panel{display:grid;gap:12px;margin-bottom:12px;padding:17px;border:1px solid rgba(251,113,133,.38);border-radius:12px;background:rgba(127,29,29,.16)}.refund-panel h3{color:#fecdd3!important;margin-bottom:0!important}.refund-panel h3 svg{color:#fb7185!important}.refund-panel p{font-size:.8rem;line-height:1.6;color:#e2e8f0}.refund-panel label{display:grid;gap:6px;font-size:.68rem;font-weight:700;color:#cbd5e1}.refund-panel input:not([type=checkbox]){padding:10px;border:1px solid rgba(203,213,225,.16);border-radius:8px;background:#0a1524;color:#f8fafc;outline:0}
.refund-panel .refund-check{display:flex;align-items:flex-start;gap:9px;font-size:.78rem;color:#f8fafc}.refund-check input{width:18px;height:18px;margin-top:1px;accent-color:#fb7185;flex:0 0 auto}
.refund-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}.refund-actions button{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:11px 15px;border-radius:8px;font-weight:800;font-size:.75rem;cursor:pointer}.refund-back{border:1px solid rgba(203,213,225,.16);background:transparent;color:#cbd5e1}.refund-confirm{border:0;background:#fb7185;color:#2a0a10}.refund-confirm:disabled,.refund-back:disabled{opacity:.5;cursor:not-allowed}
.refund-hint{font-weight:600;color:#fcd36c;line-height:1.4}
.order-cancel-badge{display:block;margin-top:4px;font-style:normal;font-size:.62rem;font-weight:800;color:#fda4af}.order-cancel-badge.cancel-refunded{color:#86efac}.order-cancel-badge.cancel-declined{color:#cbd5e1}
.order-cancel-request{display:grid;gap:10px;margin-bottom:12px;padding:17px;border:1px solid rgba(251,113,133,.38);border-radius:12px;background:rgba(127,29,29,.12)}.order-cancel-request.cancel-refunded,.order-cancel-request.cancel-declined{border-color:rgba(203,213,225,.16);background:rgba(255,255,255,.03)}.order-cancel-request h3 svg{color:#fb7185!important}.order-cancel-request p{font-size:.8rem;line-height:1.55;color:#e2e8f0}.order-cancel-request dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
.order-cancel-decline{display:grid;gap:10px}.order-cancel-decline label{display:grid;gap:6px;font-size:.68rem;font-weight:700;color:#cbd5e1}.order-cancel-decline textarea{padding:10px;border:1px solid rgba(203,213,225,.16);border-radius:8px;background:#0a1524;color:#f8fafc;outline:0;font:inherit;resize:vertical}
.refund-actions.is-start{justify-content:flex-start}
.order-alerts-bar.is-cancel{border-color:rgba(251,113,133,.45);background:linear-gradient(135deg,rgba(64,14,24,.85),rgba(39,9,18,.9))}.order-alerts-bar.is-cancel .order-alerts-copy svg{color:#fb7185}
.reconcile-open{display:inline-flex;align-items:center;gap:7px;margin-top:14px;padding:9px 12px;border:1px solid rgba(103,220,243,.35);border-radius:8px;background:rgba(34,199,232,.08);color:#80e8f9;font-size:.74rem;font-weight:800;cursor:pointer}.reconcile-open:hover{background:rgba(34,199,232,.15)}.reconcile-open:disabled{opacity:.55;cursor:wait}
.order-attempts{margin-bottom:12px;padding:17px;border:1px solid rgba(203,213,225,.1);border-radius:12px;background:rgba(5,14,26,.38)}.order-attempts>div{display:grid;grid-template-columns:110px 1fr 170px 140px;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid rgba(203,213,225,.07);font-size:.76rem;color:#c4d0de}.order-attempts>div:last-child{border-bottom:0}.order-attempts small{color:#8d9db0;text-align:right}.attempt-approved{color:#65e7b5}.attempt-rejected,.attempt-cancelled,.attempt-error,.attempt-charged_back{color:#fda4af}.attempt-in_process,.attempt-in_mediation{color:#fcd36c}
@media(max-width:680px){.order-attempts>div{grid-template-columns:1fr auto}.order-attempts small{text-align:left}}
.order-alerts-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:14px 16px;border:1px solid rgba(34,199,232,.32);border-radius:14px;background:linear-gradient(135deg,rgba(14,42,64,.85),rgba(9,24,39,.9))}
.order-alerts-copy{display:flex;align-items:flex-start;gap:11px;min-width:0;flex:1}
.order-alerts-copy svg{color:#67dcf3;flex-shrink:0;margin-top:2px}
.order-alerts-copy div{display:grid;gap:3px}
.order-alerts-copy strong{font-size:.86rem;color:#f8fafc}
.order-alerts-copy span{font-size:.76rem;color:#a5b8cc;line-height:1.45}
.order-alerts-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.order-alert-btn{display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 13px;border-radius:9px;border:1px solid rgba(103,220,243,.35);background:rgba(34,199,232,.09);color:#9cecf8;font-size:.74rem;font-weight:800;cursor:pointer}
.order-alert-btn:hover{background:rgba(34,199,232,.18)}
.order-alert-btn.is-primary{border:0;background:#22c7e8;color:#031319}
.order-alert-btn.is-primary:hover{background:#52d5f0}
`;

export default AdminOrders;
