import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Landmark, LoaderCircle, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { getSession } from '../utils/security';
import { toast } from 'sonner';
import { couponOrdersCsv, filterCouponOrders, summarizeCouponOrders } from '../utils/couponReporting';
import { refundErrorMessage } from '../utils/refund';
import '../styles/admin-finance.css';
import CouponDiscountEditor from './CouponDiscountEditor';

const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = value => value ? new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }) : '—';
const paymentLabel = { paid: 'Confirmado', pending: 'Pendente', failed: 'Falhou', refunded: 'Estornado' };
const paymentTone = { paid: 'is-ok', pending: 'is-warn', failed: 'is-bad', refunded: 'is-bad' };
const commissionTone = { available: 'is-ok', pending: 'is-warn', paid: 'is-info' };
const methodLabel = { pix: 'Pix', credit_card: 'Cartão de crédito', debit_card: 'Cartão de débito', account_money: 'Saldo Mercado Pago' };
const eventLabel = { approved: 'aprovado', pending: 'pendente', in_process: 'em análise', authorized: 'autorizado', rejected: 'recusado', cancelled: 'cancelado', refunded: 'estornado', charged_back: 'contestado', in_mediation: 'em reclamação' };
const roleLabel = { influencer: 'Influenciador(a)', marketing: 'Marketing', development: 'Desenvolvimento', other: 'Outro' };
// Pagamentos que pedem atenção (paymentAlerts da finance_dashboard, últimos 90 dias).
const alertLabel = {
    duplicate_approved: 'Pagamento em dobro no mesmo pedido',
    duplicate_order: 'Possível compra em dobro: outro pedido do mesmo cliente pago em até 60 minutos',
    amount_mismatch: 'Valor diferente do total do pedido',
    refunded_after_fulfillment: 'Estorno de pedido já em preparação, enviado ou entregue',
    mediation: 'Reclamação aberta no Mercado Pago',
    partial_refund: 'Estorno parcial',
    reversal_other: 'Estorno ou contestação de outro pagamento do pedido',
};
const alertAttemptLabel = { approved: 'aprovado', refunded: 'estornado', charged_back: 'contestado', in_mediation: 'em reclamação', cancelled: 'cancelado', rejected: 'recusado' };
const normalizeAlert = alert => ({
    id: alert.id || `${alert.order_id || alert.orderId}-${alert.provider_payment_id || alert.paymentId}-${alert.decision}`,
    decision: alert.decision,
    orderId: alert.order_id || alert.orderId || '',
    paymentId: String(alert.provider_payment_id || alert.paymentId || ''),
    amount: alert.gross_amount ?? alert.amount ?? null,
    attemptStatus: alert.attempt_status || alert.attemptStatus || '',
    // duplicate_order: o outro pedido pago do mesmo cliente.
    relatedOrderId: String(alert.related_order_id || alert.relatedOrderId || ''),
    createdAt: alert.created_at || alert.createdAt || null,
});
// Linhas de alerta (status 'alert') não são um pagamento: ficam fora da atividade recente.
const activityEvents = events => (Array.isArray(events) ? events : []).filter(event => event?.status !== 'alert');

const AdminFinance = ({ onUnauthorized }) => {
    const [data, setData] = useState({ orders: [], recipients: [], coupons: [], commissions: [], paymentEvents: [], paymentAlerts: [], mercadoPagoConfigured: false });
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState('');
    const [openCoupon, setOpenCoupon] = useState('');
    const [tab, setTab] = useState('overview');
    const [filters, setFilters] = useState({ search: '', status: '', from: '', to: '', attributedOnly: false });
    const [recipientForm, setRecipientForm] = useState({ name: '', email: '', role: 'influencer', commissionType: 'percentage', commissionValue: '', attributionScope: 'coupon', holdDays: '14' });
    const [couponForm, setCouponForm] = useState({ recipientId: '', code: '', discountType: 'percentage', discountValue: '', minimumOrderAmount: '', maxRedemptions: '' });
    // Estorno de um pagamento extra: só um alerta por vez fica com a confirmação aberta.
    const [extraRefund, setExtraRefund] = useState({ id: '', confirmed: false, busy: false });

    const invoke = useCallback(async body => {
        const token = getSession()?.token;
        if (!token) { onUnauthorized(); return { error: 'unauthorized' }; }
        try {
            const result = await supabase.functions.invoke('admin-orders', { body, headers: { 'x-admin-token': token } });
            // Resposta de erro (4xx/5xx): o código vem no corpo, que o supabase-js guarda em error.context.
            let code = result.data?.error;
            if (!code && result.error?.context?.json) {
                try { code = (await result.error.context.json())?.error; } catch { /* Resposta sem JSON. */ }
            }
            if (code === 'unauthorized') onUnauthorized();
            return { data: result.data, error: code || result.error };
        } catch (error) {
            return { data: null, error };
        }
    }, [onUnauthorized]);

    const load = useCallback(async () => {
        setLoading(true);
        const result = await invoke({ action: 'finance_dashboard' });
        if (result.error) toast.error('Não foi possível carregar a central financeira.');
        else setData(result.data);
        setLoading(false);
    }, [invoke]);

    useEffect(() => {
        const timer = window.setTimeout(load, 0);
        return () => window.clearTimeout(timer);
    }, [load]);

    const metrics = useMemo(() => {
        const paid = data.orders.filter(order => order.payment_status === 'paid');
        const refunded = data.orders.filter(order => order.payment_status === 'refunded');
        const gross = paid.reduce((sum, order) => sum + Number(order.total || 0), 0);
        const fees = paid.reduce((sum, order) => sum + Number(order.provider_fee || 0), 0);
        const net = paid.reduce((sum, order) => sum + Number(order.net_amount ?? (Number(order.total || 0) - Number(order.provider_fee || 0))), 0);
        const pending = data.commissions.filter(item => item.status === 'pending').reduce((sum, item) => sum + Number(item.amount || 0), 0);
        const available = data.commissions.filter(item => item.status === 'available').reduce((sum, item) => sum + Number(item.amount || 0), 0);
        const paidOut = data.commissions.filter(item => item.status === 'paid').reduce((sum, item) => sum + Number(item.amount || 0), 0);
        return { gross, fees, net, pending, available, paidOut, paidCount: paid.length, refunded: refunded.reduce((sum, order) => sum + Number(order.total || 0), 0), pendingPayments: data.orders.filter(order => order.payment_status === 'pending').length };
    }, [data]);
    const alerts = useMemo(() => (Array.isArray(data.paymentAlerts) ? data.paymentAlerts : []).map(normalizeAlert), [data.paymentAlerts]);
    const filteredOrders = useMemo(() => filterCouponOrders(data.orders, filters), [data.orders, filters]);
    const filteredMetrics = useMemo(() => summarizeCouponOrders(filteredOrders), [filteredOrders]);
    const filter = event => setFilters(current => ({ ...current, [event.target.name]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
    const exportOrders = () => {
        let url;
        try {
            url = URL.createObjectURL(new Blob([couponOrdersCsv(filteredOrders)], { type: 'text/csv;charset=utf-8;' }));
            const anchor = document.createElement('a');
            anchor.href = url; anchor.download = `graphene-vendas-cupons-${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(anchor); anchor.click(); anchor.remove();
        } catch { toast.error('Não foi possível exportar o relatório. Tente novamente.'); }
        finally { if (url) window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
    };

    const createRecipient = async event => {
        event.preventDefault();
        setBusy('recipient');
        const result = await invoke({ action: 'create_recipient', ...recipientForm, commissionValue: Number(recipientForm.commissionValue), holdDays: Number(recipientForm.holdDays) });
        setBusy('');
        if (result.error) return toast.error('Revise os dados da pessoa que receberá comissão.');
        toast.success('Recebedor de comissão cadastrado.');
        setRecipientForm({ name: '', email: '', role: 'influencer', commissionType: 'percentage', commissionValue: '', attributionScope: 'coupon', holdDays: '14' });
        load();
    };

    const createCoupon = async event => {
        event.preventDefault();
        setBusy('coupon');
        const result = await invoke({ action: 'create_coupon', ...couponForm, discountValue: Number(couponForm.discountValue), minimumOrderAmount: Number(couponForm.minimumOrderAmount || 0) });
        setBusy('');
        if (result.error) return toast.error(result.error === 'coupon_exists' ? 'Esse código já existe.' : 'Revise os dados do cupom.');
        toast.success('Cupom criado e pronto para uso.');
        setCouponForm({ recipientId: '', code: '', discountType: 'percentage', discountValue: '', minimumOrderAmount: '', maxRedemptions: '' });
        load();
    };

    const toggleCoupon = async coupon => {
        setBusy(coupon.id);
        const result = await invoke({ action: 'toggle_coupon', id: coupon.id, isActive: !coupon.is_active });
        setBusy('');
        if (result.error) return toast.error('Não foi possível atualizar o cupom.');
        setData(current => ({ ...current, coupons: current.coupons.map(item => item.id === coupon.id ? result.data.coupon : item) }));
    };

    const settleRecipient = async recipient => {
        const available = data.commissions.filter(item => item.recipient_id === recipient.id && item.status === 'available');
        const total = available.reduce((sum, item) => sum + Number(item.amount || 0), 0);
        if (!available.length) return toast.message('Não há comissão liberada para este recebedor.');
        const reference = window.prompt(`Confirme a referência do Pix de ${money(total)} para ${recipient.name}.`);
        if (!reference) return;
        setBusy(`payout-${recipient.id}`);
        const result = await invoke({ action: 'settle_recipient_commissions', recipientId: recipient.id, reference });
        setBusy('');
        if (result.error) return toast.error('Não foi possível registrar o pagamento.');
        toast.success(`Repasse de ${money(result.data.total)} registrado.`);
        load();
    };

    const updateRecipient = async recipient => {
        setBusy(`recipient-${recipient.id}`);
        const result = await invoke({ action: 'update_recipient', id: recipient.id, commissionType: recipient.commission_type, commissionValue: Number(recipient.commission_value), attributionScope: recipient.attribution_scope, holdDays: Number(recipient.hold_days), isActive: !recipient.is_active });
        setBusy('');
        if (result.error) return toast.error('Não foi possível atualizar o recebedor.');
        setData(current => ({ ...current, recipients: current.recipients.map(item => item.id === recipient.id ? result.data.recipient : item) }));
    };

    const refundExtra = async alert => {
        if (!extraRefund.confirmed || extraRefund.busy) return;
        setExtraRefund(current => ({ ...current, busy: true }));
        const result = await invoke({ action: 'refund_extra_payment', orderId: alert.orderId, paymentId: alert.paymentId });
        if (result.error) {
            setExtraRefund(current => ({ ...current, busy: false }));
            toast.error(refundErrorMessage(typeof result.error === 'string' ? result.error : ''));
            return;
        }
        setExtraRefund({ id: '', confirmed: false, busy: false });
        if (result.data?.pending) toast.success('O Mercado Pago aceitou o estorno e está processando. O alerta atualiza sozinho quando terminar.');
        else toast.success(`Estorno de ${money(result.data?.amount ?? alert.amount)} feito. O pedido não muda.`);
        load();
    };

    if (loading) return <div className="gx-loading"><LoaderCircle size={16} className="spin"/> Carregando central financeira...</div>;

    return <section className="finance-center">
        <div className="finance-provider">
            <span><strong>Mercado Pago</strong> · <span className={data.mercadoPagoConfigured ? 'is-on' : 'is-off'}>{data.mercadoPagoConfigured ? 'Integração de checkout configurada' : 'Aguardando credenciais de produção'}</span></span>
            <span>Dados financeiros registrados após a confirmação do pagamento.</span>
        </div>

        <div className="gx-metrics">
            <div><small>{metrics.paidCount} pagamentos aprovados</small><strong>{money(metrics.gross)}</strong><span>Vendas confirmadas</span></div>
            <div><small>Valor após taxa informada pelo provedor</small><strong>{money(metrics.net)}</strong><span>Receita líquida registrada</span></div>
            <div><small>Registradas nos pagamentos confirmados</small><strong>{money(metrics.fees)}</strong><span>Taxas Mercado Pago</span></div>
            <div><small>{money(metrics.pending)} ainda no prazo de segurança</small><strong>{money(metrics.available)}</strong><span>Repasses disponíveis</span></div>
        </div>

        <nav className="gx-tabs" aria-label="Partes do financeiro">
            <button type="button" className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Visão geral</button>
            <button type="button" className={tab === 'transactions' ? 'active' : ''} onClick={() => setTab('transactions')}>Vendas e cupons</button>
            <button type="button" className={tab === 'commissions' ? 'active' : ''} onClick={() => setTab('commissions')}>Comissões e repasses</button>
            <button type="button" className={tab === 'coupons' ? 'active' : ''} onClick={() => setTab('coupons')}>Cupons</button>
            <button type="button" className="refresh" onClick={load}><RefreshCw size={15}/> Atualizar</button>
        </nav>

        {tab === 'coupons' && <p className="finance-result-count">Os usos de cupom incluem pedidos em revisão, ainda sem pagamento. Para conferir vendas pagas por parceiro, abra a aba Vendas e cupons.</p>}

        {tab === 'overview' && <div className="finance-grid">
            {alerts.length > 0 && <section className="finance-card finance-card-wide finance-alerts"><div className="finance-card-title"><div><h2>Pagamentos que pedem atenção</h2><p>Últimos 90 dias. Confira cada um no site do Mercado Pago antes de agir.</p></div></div>
                <div className="finance-alert-list">{alerts.map(alert => <article key={alert.id}>
                    <div><strong>{alertLabel[alert.decision] || 'Pagamento que pede conferência'}</strong><small>Pedido #{alert.orderId.slice(-8).toUpperCase() || '—'} · pagamento {alert.paymentId ? `nº ${alert.paymentId}` : 'sem número'}{alert.attemptStatus ? ` · ${alertAttemptLabel[alert.attemptStatus] || 'situação não informada'}` : ''}{alert.relatedOrderId ? ` · outro pedido #${alert.relatedOrderId.slice(-8).toUpperCase()}` : ''} · {date(alert.createdAt)}</small></div>
                    <b>{alert.amount != null ? money(alert.amount) : '—'}</b>
                    {alert.decision === 'duplicate_approved' && alert.attemptStatus === 'approved' && /^\d{1,20}$/.test(alert.paymentId) && (extraRefund.id === alert.id ? <div className="finance-alert-confirm">
                        <label className="gx-check"><input type="checkbox" checked={extraRefund.confirmed} onChange={event => setExtraRefund(current => ({ ...current, confirmed: event.target.checked }))} /> Confirmo o estorno de {alert.amount != null ? money(alert.amount) : 'este pagamento'}. O estorno não pode ser desfeito.</label>
                        <div><button type="button" className="gx-btn gx-btn-outline gx-btn-sm" onClick={() => setExtraRefund({ id: '', confirmed: false, busy: false })} disabled={extraRefund.busy}>Voltar</button><button type="button" className="gx-btn gx-btn-danger gx-btn-sm" onClick={() => refundExtra(alert)} disabled={!extraRefund.confirmed || extraRefund.busy}>{extraRefund.busy ? <LoaderCircle size={16} className="spin"/> : <RotateCcw size={16}/>} Confirmar estorno</button></div>
                    </div> : <button type="button" className="gx-btn gx-btn-danger gx-btn-sm" onClick={() => setExtraRefund({ id: alert.id, confirmed: false, busy: false })}><RotateCcw size={16}/> Estornar este pagamento</button>)}
                </article>)}</div>
            </section>}
            <section className="finance-card finance-card-wide"><div className="finance-card-title"><div><h2>Resumo operacional</h2><p>Valores consolidados exclusivamente das vendas deste site.</p></div></div><div className="gx-metrics"><div><strong>{metrics.pendingPayments}</strong><span>Pagamentos pendentes</span></div><div><strong>{money(metrics.refunded)}</strong><span>Estornos registrados</span></div><div><strong>{money(metrics.paidOut)}</strong><span>Comissões já pagas</span></div><div><strong>{data.coupons.filter(coupon => coupon.is_active).length}</strong><span>Cupons ativos</span></div></div></section>
            <section className="finance-card"><div className="finance-card-title"><div><h2>Controles automáticos</h2><p>Proteções aplicadas ao fluxo financeiro.</p></div></div><ul className="finance-checklist"><li>Pagamento só vira venda após confirmação do Mercado Pago.</li><li>Comissão fica retida até o prazo definido.</li><li>Estorno cancela comissões ainda não pagas.</li><li>Preço e desconto são validados no servidor.</li></ul></section>
            <section className="finance-card"><div className="finance-card-title"><div><h2>Atividade recente</h2><p>Últimas atualizações recebidas.</p></div></div>{activityEvents(data.paymentEvents).length ? <div className="finance-events">{activityEvents(data.paymentEvents).slice(0, 5).map(event => <div key={event.id}><div><strong>{methodLabel[event.payment_method] || event.payment_method || 'Pagamento Mercado Pago'}</strong><small>{date(event.created_at)} · {eventLabel[event.status] || event.status}</small></div><b>{event.gross_amount ? money(event.gross_amount) : '—'}</b></div>)}</div> : <div className="finance-empty">Nenhum evento de pagamento recebido ainda.</div>}</section>
        </div>}

        {tab === 'transactions' && <section className="finance-card">
            <div className="finance-card-title"><div><h2>Vendas por cupom e parceiro</h2><p>Consulta dos {data.orders.length} pedidos carregados (até os 300 mais recentes). Vendas confirmadas não incluem pendências ou estornos.</p></div></div>
            <div className="finance-coupon-filters">
                <label className="gx-field finance-search"><span>Buscar cupom, parceiro, cliente ou pedido</span><input name="search" type="search" placeholder="Digite para filtrar" value={filters.search} onChange={filter}/></label>
                <label className="gx-field"><span>Pagamento</span><select name="status" value={filters.status} onChange={filter}><option value="">Todos</option>{Object.entries(paymentLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className="gx-field"><span>De</span><input type="date" name="from" value={filters.from} max={filters.to || undefined} onChange={filter}/></label>
                <label className="gx-field"><span>Até</span><input type="date" name="to" value={filters.to} min={filters.from || undefined} onChange={filter}/></label>
                <label className="gx-check"><input type="checkbox" name="attributedOnly" checked={filters.attributedOnly} onChange={filter}/> Apenas pedidos com cupom</label>
                <button type="button" className="gx-btn gx-btn-outline finance-export" onClick={exportOrders} disabled={!filteredOrders.length}><Download size={15}/> Exportar seleção CSV</button>
            </div>
            <div className="gx-metrics finance-filter-metrics" aria-live="polite"><div><strong>{filteredMetrics.paidCount}</strong><span>Vendas confirmadas</span></div><div><strong>{money(filteredMetrics.gross)}</strong><span>Valor confirmado</span></div><div><strong>{money(filteredMetrics.discounts)}</strong><span>Descontos em vendas confirmadas</span></div><div><strong>{filteredMetrics.pendingCount}</strong><span>Pagamentos pendentes</span></div></div>
            <p className="finance-result-count">{filteredOrders.length} pedidos na seleção · datas no horário de Brasília.</p>
            {filteredOrders.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Pedido</th><th>Cliente</th><th>Pagamento</th><th>Cupom / parceiro</th><th className="is-money">Total do pedido</th><th className="is-money">Taxa</th><th className="is-money">Líquido</th></tr></thead><tbody>{filteredOrders.map(order => <tr key={order.id}><td data-label="Pedido"><strong>#{order.id.slice(-8).toUpperCase()}</strong><small>{date(order.created_at)}</small></td><td data-label="Cliente">{order.customer_email}</td><td data-label="Pagamento"><span className={`gx-tag ${paymentTone[order.payment_status] || ''}`}>{paymentLabel[order.payment_status] || order.payment_status}</span><small>{methodLabel[order.payment_method] || order.payment_method || '—'}</small></td><td data-label="Cupom / parceiro">{order.discount_code ? <><strong>{order.discount_code}</strong><small>{order.commission_recipients?.name || 'Parceiro não informado'}</small><small>Desconto: {money(order.discount_amount)}</small></> : 'Sem cupom'}</td><td data-label="Total do pedido" className="is-money">{money(order.total)}</td><td data-label="Taxa" className="is-money">{order.payment_status === 'paid' ? money(order.provider_fee) : '—'}</td><td data-label="Líquido" className="is-money"><strong>{order.payment_status === 'paid' ? money(order.net_amount ?? (Number(order.total) - Number(order.provider_fee))) : '—'}</strong></td></tr>)}</tbody></table></div> : <div className="finance-empty">Nenhum pedido corresponde aos filtros.</div>}
        </section>}

        {tab === 'commissions' && <div className="finance-grid commissions-layout">
            <section className="finance-card"><div className="finance-card-title"><div><h2>Novo recebedor</h2><p>Influenciador, marketing, desenvolvimento ou outro.</p></div></div><form className="finance-form" onSubmit={createRecipient}><label className="gx-field"><span>Nome</span><input value={recipientForm.name} onChange={e => setRecipientForm({ ...recipientForm, name: e.target.value })} required /></label><label className="gx-field"><span>E-mail opcional</span><input type="email" value={recipientForm.email} onChange={e => setRecipientForm({ ...recipientForm, email: e.target.value })} /></label><div className="finance-form-row"><label className="gx-field"><span>Função</span><select value={recipientForm.role} onChange={e => setRecipientForm({ ...recipientForm, role: e.target.value })}><option value="influencer">Influenciador(a)</option><option value="marketing">Marketing</option><option value="development">Desenvolvimento</option><option value="other">Outro</option></select></label><label className="gx-field"><span>Comissão</span><select value={recipientForm.commissionType} onChange={e => setRecipientForm({ ...recipientForm, commissionType: e.target.value })}><option value="percentage">Porcentagem</option><option value="fixed">Valor fixo</option></select></label></div><div className="finance-form-row"><label className="gx-field"><span>{recipientForm.commissionType === 'percentage' ? 'Percentual' : 'Valor (R$)'}</span><input type="number" min="0" max={recipientForm.commissionType === 'percentage' ? '100' : undefined} step="0.01" value={recipientForm.commissionValue} onChange={e => setRecipientForm({ ...recipientForm, commissionValue: e.target.value })} required /></label><label className="gx-field"><span>Prazo de segurança (dias)</span><input type="number" min="0" max="180" value={recipientForm.holdDays} onChange={e => setRecipientForm({ ...recipientForm, holdDays: e.target.value })} required /></label></div><label className="gx-field"><span>Origem</span><select value={recipientForm.attributionScope} onChange={e => setRecipientForm({ ...recipientForm, attributionScope: e.target.value })}><option value="coupon">Apenas vendas com cupom próprio</option><option value="all_paid_orders">Todas as vendas aprovadas</option></select></label><button className="gx-btn gx-btn-primary" disabled={busy === 'recipient'}>{busy === 'recipient' ? <LoaderCircle size={16} className="spin"/> : <Plus size={16}/>} Adicionar recebedor</button></form></section>
            <section className="finance-card finance-card-wide"><div className="finance-card-title"><div><h2>Comissões e repasses</h2><p>Registre o Pix somente depois de realizar o pagamento real.</p></div></div>{data.recipients.length ? <div className="recipient-list">{data.recipients.map(recipient => { const recipientCommissions = data.commissions.filter(item => item.recipient_id === recipient.id); const pending = recipientCommissions.filter(item => item.status === 'pending').reduce((sum, item) => sum + Number(item.amount), 0); const available = recipientCommissions.filter(item => item.status === 'available').reduce((sum, item) => sum + Number(item.amount), 0); return <article key={recipient.id}><div><strong>{recipient.name}</strong><small>{roleLabel[recipient.role]} · {recipient.commission_type === 'percentage' ? `${recipient.commission_value}%` : money(recipient.commission_value)} · {recipient.attribution_scope === 'coupon' ? 'por cupom' : 'todas as vendas'}</small></div><div className="recipient-values"><span><small>Em análise</small>{money(pending)}</span><span><small>Liberado</small>{money(available)}</span></div><div className="recipient-actions"><button type="button" className="gx-btn gx-btn-outline gx-btn-sm" onClick={() => updateRecipient(recipient)} disabled={busy === `recipient-${recipient.id}`}>{recipient.is_active ? 'Pausar' : 'Ativar'}</button><button type="button" className="gx-btn gx-btn-primary gx-btn-sm" onClick={() => settleRecipient(recipient)} disabled={!available || busy === `payout-${recipient.id}`}>{busy === `payout-${recipient.id}` ? <LoaderCircle size={16} className="spin"/> : <Landmark size={16}/>} Registrar Pix</button></div></article>; })}</div> : <div className="finance-empty">Cadastre os recebedores para começar a calcular as comissões.</div>}</section>
            <section className="finance-card finance-card-wide"><div className="finance-card-title"><div><h2>Histórico de comissões</h2><p>Rastreabilidade por pedido, pessoa e estado de pagamento.</p></div></div>{data.commissions.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Recebedor</th><th>Pedido</th><th className="is-money">Base</th><th className="is-money">Comissão</th><th>Liberada em</th><th>Status</th></tr></thead><tbody>{data.commissions.map(commission => <tr key={commission.id}><td data-label="Recebedor">{commission.commission_recipients?.name || '—'}</td><td data-label="Pedido">#{commission.orders?.id?.slice(-8).toUpperCase() || '—'}</td><td data-label="Base" className="is-money">{money(commission.base_amount)}</td><td data-label="Comissão" className="is-money"><strong>{money(commission.amount)}</strong></td><td data-label="Liberada em">{date(commission.available_at)}</td><td data-label="Status"><span className={`gx-tag ${commissionTone[commission.status] || 'is-bad'}`}>{commission.status === 'available' ? 'Liberada' : commission.status === 'pending' ? 'Em análise' : commission.status === 'paid' ? 'Paga' : 'Cancelada'}</span></td></tr>)}</tbody></table></div> : <div className="finance-empty">Nenhuma comissão foi gerada ainda.</div>}</section>
        </div>}

        {tab === 'coupons' && <div className="finance-grid coupons-layout"><section className="finance-card"><div className="finance-card-title"><div><h2>Novo cupom</h2><p>Desconto do cliente associado a um recebedor.</p></div></div><form className="finance-form" onSubmit={createCoupon}><label className="gx-field"><span>Recebedor</span><select value={couponForm.recipientId} onChange={e => setCouponForm({ ...couponForm, recipientId: e.target.value })} required><option value="">Selecione</option>{data.recipients.filter(item => item.is_active).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label className="gx-field"><span>Código</span><input value={couponForm.code} onChange={e => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} placeholder="Ex.: SEUNOME10" maxLength="40" required /></label><div className="finance-form-row"><label className="gx-field"><span>Desconto</span><select value={couponForm.discountType} onChange={e => setCouponForm({ ...couponForm, discountType: e.target.value })}><option value="percentage">Porcentagem</option><option value="fixed">Valor fixo</option></select></label><label className="gx-field"><span>{couponForm.discountType === 'percentage' ? 'Percentual' : 'Valor (R$)'}</span><input type="number" min="0" step="0.01" value={couponForm.discountValue} onChange={e => setCouponForm({ ...couponForm, discountValue: e.target.value })} required /></label></div><div className="finance-form-row"><label className="gx-field"><span>Pedido mínimo (R$)</span><input type="number" min="0" step="0.01" value={couponForm.minimumOrderAmount} onChange={e => setCouponForm({ ...couponForm, minimumOrderAmount: e.target.value })} /></label><label className="gx-field"><span>Limite de usos</span><input type="number" min="1" value={couponForm.maxRedemptions} onChange={e => setCouponForm({ ...couponForm, maxRedemptions: e.target.value })} placeholder="Sem limite" /></label></div><button className="gx-btn gx-btn-primary" disabled={busy === 'coupon' || !data.recipients.some(item => item.is_active)}>{busy === 'coupon' ? <LoaderCircle size={16} className="spin"/> : <Plus size={16}/>} Criar cupom</button></form></section><section className="finance-card finance-card-wide"><div className="finance-card-title"><div><h2>Cupons de indicação</h2><p>Ative ou pause códigos sem apagar o histórico. Em Descontos, ajuste o % do influencer e dê % especial em produtos escolhidos.</p></div></div>{data.coupons.length ? <div className="coupon-list">{data.coupons.map(coupon => <article key={coupon.id}><div><strong>{coupon.code}</strong><small>{coupon.commission_recipients?.name || '—'} · {coupon.discount_type === 'percentage' ? `${coupon.discount_value}% de desconto` : `${money(coupon.discount_value)} de desconto`}</small></div><span className="coupon-usage">{coupon.redeemed_count}{coupon.max_redemptions ? ` / ${coupon.max_redemptions}` : ''} usos</span><div className="coupon-actions"><button type="button" className="gx-btn gx-btn-outline gx-btn-sm" aria-expanded={openCoupon === coupon.id} onClick={() => setOpenCoupon(current => current === coupon.id ? '' : coupon.id)}>{openCoupon === coupon.id ? 'Fechar' : 'Descontos'}</button><button type="button" className={`gx-btn gx-btn-sm ${coupon.is_active ? 'gx-btn-outline' : 'gx-btn-primary'}`} onClick={() => toggleCoupon(coupon)} disabled={busy === coupon.id}>{coupon.is_active ? 'Pausar' : 'Ativar'}</button></div>{openCoupon === coupon.id && <CouponDiscountEditor coupon={coupon} onUnauthorized={onUnauthorized} onCouponChange={updated => setData(current => ({ ...current, coupons: current.coupons.map(item => item.id === updated.id ? updated : item) }))} />}</article>)}</div> : <div className="finance-empty">Crie o primeiro cupom para começar a atribuir vendas.</div>}</section></div>}
    </section>;
};

export default AdminFinance;
