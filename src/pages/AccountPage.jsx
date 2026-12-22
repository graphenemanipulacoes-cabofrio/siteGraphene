import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLocation } from 'react-router-dom';
import { FlaskConical, KeyRound, LayoutGrid, LoaderCircle, LogOut, Monitor, PackageCheck, ShieldCheck, ShoppingBag, UserRound, Users, XCircle } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { supabase } from '../lib/supabaseClient';
import { orderPaymentStatus } from '../lib/checkoutApi';
import { payLinkLabel } from '../utils/paymentViews';
import { orderItemsBrief, orderNumber, paymentMethodLabel } from '../utils/orderConfirmation';
import StoreLayout from '../components/StoreLayout';
import PasswordField from '../components/PasswordField';
import { getWhatsAppUrl } from '../config';
import { useStore } from '../context/StoreContext';
import { isAdminPreview } from '../utils/adminPreview';
import { requestOrderCancellation } from '../lib/orderCancelApi';
import { cancelErrorMessage, cancellationMode, cancellationStatusText, orderCancellation, CANCEL_WINDOW_DAYS } from '../utils/orderCancellation';

const money = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const statusLabel = status => ({ awaiting_payment: 'Aguardando pagamento', paid: 'Pagamento aprovado', processing: 'Em preparação', shipped: 'Enviado', delivered: 'Entregue', cancelled: 'Cancelado' })[status] || status;
// "Pagar agora": só pedidos recentes ainda sem pagamento, e só quando o servidor confirma que dá para pagar no site.
// O servidor recusa pedidos antigos ou com produto fora do site (order_expired); a conta aqui só evita consultas à toa.
// Texto do botão (payLinkLabel): 'Pagar agora', 'Ver o Pix', 'Ver pagamento em análise' ou 'Ver o pagamento'.
const PAYABLE_ORDER_DAYS = 7;
const passwordErrors = {
    same_password: 'A nova senha precisa ser diferente da atual.',
    weak_password: 'Essa senha é fraca demais. Use pelo menos 10 caracteres, misturando letras, números e símbolos.',
    reauthentication_needed: 'Por segurança, saia e entre de novo na conta antes de trocar a senha.',
};

const orderFields = 'id,total,status,payment_status,payment_method,payment_details,paid_at,created_at,updated_at,delivered_at,carrier,tracking_code,order_items(product_id,product_name,quantity,variant),order_cancellations(id,status,mode,reason,answer,requested_at,decided_at)';

// Cancelamento pelo cliente (função order-cancel). Antes do preparo, o reembolso sai na hora; depois, a farmácia analisa.
const CancelPanel = ({ order, mode, customerId, onClose, onDone }) => {
    const [reason, setReason] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const submit = async event => {
        event.preventDefault();
        if (!confirmed || busy) return;
        setBusy(true);
        try {
            const result = await requestOrderCancellation(order.id, reason, { expectedUserId: customerId });
            if (result.status === 'refunded') toast.success('Pedido cancelado. O reembolso foi feito pelo mesmo meio de pagamento.');
            else if (result.status === 'refunding') toast.success('Pedido cancelado. O Mercado Pago está processando o reembolso.');
            else toast.success('Recebemos seu pedido de cancelamento. A farmácia vai analisar e a resposta aparece aqui.');
            onDone();
        } catch (error) {
            toast.error(cancelErrorMessage(error?.code));
            if (['already_cancelled', 'deadline_passed', 'not_paid'].includes(error?.code)) onDone();
        } finally {
            setBusy(false);
        }
    };
    return <form className="order-cancel-panel" onSubmit={submit}>
        <h3><XCircle size={17}/> Cancelar pedido #{orderNumber(order.id)}</h3>
        {mode === 'auto'
            ? <p>A farmácia ainda não começou a preparar este pedido. Ao confirmar, ele é cancelado e o reembolso de <strong>{money(order.total)}</strong> é feito na hora, pelo mesmo meio de pagamento: no Pix, o valor volta para a conta que pagou; no cartão, o estorno aparece na fatura conforme o prazo do banco.</p>
            : <p>A farmácia já começou a cuidar deste pedido. Seu pedido de cancelamento vai para análise, e a resposta aparece aqui em Minha conta. Você tem {CANCEL_WINDOW_DAYS} dias a partir do recebimento para desistir da compra.</p>}
        <label>Motivo (opcional)<textarea value={reason} maxLength={500} rows={2} onChange={event => setReason(event.target.value)} placeholder="Ex.: comprei errado, desisti da compra" /></label>
        <label className="order-cancel-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> Quero cancelar este pedido.</label>
        <div className="order-cancel-actions">
            <button type="button" onClick={onClose} disabled={busy}>Voltar</button>
            <button type="submit" className="is-danger" disabled={!confirmed || busy}>{busy ? <LoaderCircle size={16} className="spin"/> : <XCircle size={16}/>} {mode === 'auto' ? 'Cancelar e reembolsar' : 'Pedir cancelamento'}</button>
        </div>
    </form>;
};

// Troca da senha da própria conta (clientes, parceiros, equipe e administradores).
// Quem entra só com Google também pode criar uma senha aqui para entrar por e-mail.
const PasswordChange = () => {
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [saving, setSaving] = useState(false);
    const submit = async event => {
        event.preventDefault();
        if (password.length < 10) return toast.error('Use uma senha com pelo menos 10 caracteres.');
        if (password !== confirm) return toast.error('As duas senhas não são iguais.');
        setSaving(true);
        try {
            const { error } = await supabase.auth.updateUser({ password });
            if (error) { toast.error(passwordErrors[error.code] || 'Não foi possível trocar a senha agora. Tente novamente.'); return; }
            setPassword(''); setConfirm('');
            toast.success('Senha alterada. Use a nova senha no próximo acesso.');
        } catch {
            toast.error('Não foi possível trocar a senha agora. Tente novamente.');
        } finally {
            setSaving(false);
        }
    };
    return <form className="account-password store-card" onSubmit={submit}>
        <h2><KeyRound size={18}/> Alterar senha</h2>
        <label>Nova senha<PasswordField autoComplete="new-password" minLength={10} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} /></label>
        <label>Repita a nova senha<PasswordField autoComplete="new-password" minLength={10} maxLength={128} required value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
        <button disabled={saving}>{saving ? 'Salvando…' : 'Salvar nova senha'}</button>
    </form>;
};

// Pedidos sobre dados pessoais (LGPD, artigo 18). A farmácia confere a conta e responde pelo WhatsApp.
const privacyRequests = [
    ['Receber uma cópia', 'quero receber uma cópia dos meus dados'],
    ['Corrigir meus dados', 'quero corrigir meus dados'],
    ['Excluir minha conta', 'quero excluir minha conta e meus dados'],
];
const AccountPrivacy = ({ email }) => <section className="account-privacy store-card" aria-labelledby="account-privacy-title">
    <h2 id="account-privacy-title"><ShieldCheck size={18}/> Seus dados e privacidade</h2>
    <p>Faça o pedido pelo WhatsApp da farmácia. Pedidos e registros que a lei manda guardar continuam arquivados pelo prazo legal. <Link to="/privacidade">Aviso de Privacidade</Link></p>
    <div>{privacyRequests.map(([label, text]) => <a key={label} href={getWhatsAppUrl(`Privacidade: ${text} no site da Graphène. E-mail da conta: ${email}`)} target="_blank" rel="noopener noreferrer">{label}</a>)}</div>
</section>;

const AccountPage = () => {
    const { customer, authReady, staffRole } = useStore();
    const [orderState, setOrderState] = useState({ customerId: null, orders: [] });
    const [ordersVersion, setOrdersVersion] = useState(0);
    const [cancelOpen, setCancelOpen] = useState(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search).get('cancelar') || '');
    const navigate = useNavigate();
    const location = useLocation();
    const adminPreview = isAdminPreview(location.search);

    useEffect(() => {
        if (!customer) return;
        let active = true;
        supabase.from('orders')
            .select(orderFields)
            .order('created_at', { ascending: false }).then(({ data, error }) => {
            if (!active) return;
            if (error) toast.error('Não foi possível carregar seus pedidos agora. Atualize a página.');
            setOrderState({ customerId: customer.id, orders: data || [] });
        }, () => { if (active) setOrderState({ customerId: customer.id, orders: [] }); });
        return () => { active = false; };
    }, [customer, ordersVersion]);

    const [payLinks, setPayLinks] = useState({});
    useEffect(() => {
        if (!customer || orderState.customerId !== customer.id) return undefined;
        const since = Date.now() - PAYABLE_ORDER_DAYS * 86_400_000;
        const candidates = orderState.orders.filter(order => ['pending', 'failed'].includes(order.payment_status) && order.status === 'awaiting_payment' && Date.parse(order.created_at) >= since).slice(0, 3);
        if (!candidates.length) return undefined;
        let active = true;
        // Sem resposta do servidor, o pedido aparece como antes, sem o botão. Exceção à regra do aviso (toast) em
        // toda chamada: consulta opcional, sem aviso para não mostrar erro a quem paga pelo Checkout Pro.
        Promise.allSettled(candidates.map(order => orderPaymentStatus(order.id, { expectedUserId: customer.id }))).then(results => {
            if (!active) return;
            const links = {};
            results.forEach((result, index) => {
                const label = result.status === 'fulfilled' ? payLinkLabel(result.value) : null;
                if (label) links[candidates[index].id] = label;
            });
            setPayLinks(links);
        });
        return () => { active = false; };
    }, [customer, orderState]);

    const logout = async () => { await supabase.auth.signOut({ scope: 'local' }); navigate('/'); };
    if (!authReady) return <StoreLayout><div className="account-loading">Carregando sua conta...</div></StoreLayout>;
    if (!customer && adminPreview) return <StoreLayout><section className="account-page"><div className="container account-container"><div className="account-hero"><div><span className="eyebrow">Visualização administrativa</span><h1>Área do cliente</h1><p>Pré-visualização da experiência do cliente, sem dados pessoais ou ações de compra.</p></div><Link className="account-admin-back" to="/admin"><ShieldCheck size={16}/> Voltar ao painel</Link></div><div className="account-grid"><aside className="account-profile store-card"><div className="account-avatar"><UserRound size={24}/></div><h2>Dados do cliente</h2><p>Nenhuma conta selecionada</p><small>Entre como cliente para consultar dados reais.</small></aside><div className="account-orders"><h2><PackageCheck size={21}/> Meus pedidos</h2><div className="orders-empty store-card"><ShoppingBag size={30}/><h3>Visualização sem pedidos</h3><p>Os pedidos reais aparecem somente para o cliente autenticado.</p><Link to="/entrar" state={{ returnTo: '/minha-conta' }}>Abrir login do cliente</Link></div></div></div></div><style>{accountStyles}</style></section></StoreLayout>;
    if (!customer) return <StoreLayout><section className="account-gate"><UserRound size={38}/><h1>Entre para acessar sua conta</h1><p>Veja seus pedidos e mantenha seus dados de compra organizados em um único lugar.</p><Link to="/entrar" state={{ returnTo: '/minha-conta' }} className="btn-cta-blue">Entrar ou criar conta</Link></section><style>{accountStyles}</style></StoreLayout>;
    const ordersLoading = orderState.customerId !== customer.id;
    const orders = ordersLoading ? [] : orderState.orders;

    return <StoreLayout><section className="account-page"><Toaster position="top-right" richColors /><div className="container account-container">
        <div className="account-hero"><div><span className="eyebrow">Minha conta</span><h1>Olá, {customer.email.split('@')[0]}</h1><p>Gerencie seus pedidos e informações de compra.</p></div><button onClick={logout}><LogOut size={16}/> Sair</button></div>
        <div className="account-grid"><aside className="account-profile store-card"><div className="account-avatar">{customer.email.slice(0,1).toUpperCase()}</div><h2>Seus dados</h2><p>{customer.email}</p><small>Conta criada em {new Date(customer.created_at).toLocaleDateString('pt-BR')}</small>{staffRole && <nav className="account-staff-links" aria-label="Áreas da equipe"><strong>{staffRole === 'admin' ? 'Administrador' : staffRole === 'farmaceutico' ? 'Farmacêutico' : 'Balcão'}</strong><Link to="/colaboradores"><LayoutGrid size={15}/> Área da equipe</Link>{staffRole === 'admin' && <Link to="/admin"><ShieldCheck size={15}/> Administração</Link>}{(staffRole === 'admin' || staffRole === 'farmaceutico') && <Link to="/farmaceutico"><FlaskConical size={15}/> Farmacêutico</Link>}<Link to="/balcaographene"><Monitor size={15}/> Balcão</Link>{staffRole === 'admin' && <Link to="/parceiros/painel"><Users size={15}/> Parceiros</Link>}</nav>}</aside>
            <div className="account-orders"><h2><PackageCheck size={21}/> Meus pedidos</h2>{ordersLoading ? <div className="orders-empty store-card"><p>Carregando pedidos...</p></div> : orders.length === 0 ? <div className="orders-empty store-card"><ShoppingBag size={30}/><h3>Ainda não há pedidos</h3><p>Quando você finalizar uma compra, ela aparecerá aqui.</p><Link to="/produtos">Ir para a loja</Link></div> : <div className="orders-list">{orders.map(order => {
                const brief = orderItemsBrief(order.order_items);
                const isPaidOrder = order.payment_status === 'paid';
                const cancellation = orderCancellation(order);
                const cancelMode = cancellationMode(order);
                return <article className="order-card store-card" key={order.id}>
                    <div><span>Pedido #{orderNumber(order.id)}</span><small>{new Date(order.created_at).toLocaleDateString('pt-BR')}{isPaidOrder ? ` · ${paymentMethodLabel(order)}` : ''}</small></div>
                    <strong>{money(order.total)}</strong>
                    <p>{statusLabel(order.status)}{brief ? ` · ${brief}` : ''}</p>
                    {order.tracking_code && <p className="order-tracking">Rastreio{order.carrier ? ` (${order.carrier})` : ''}: <strong>{order.tracking_code}</strong></p>}
                    {cancellation && <p className={`order-cancel-status is-${cancellation.status}`}>{cancellationStatusText(cancellation, order)}</p>}
                    {payLinks[order.id] ? <Link className="order-pay-link" to={`/pedido/retorno?pedido=${order.id}`}>{payLinks[order.id]}</Link> : (isPaidOrder || cancelMode) && <div className="order-links">
                        {isPaidOrder && <Link className="order-detail-link" to={`/pedido/retorno?pedido=${order.id}`}>Ver resumo do pedido</Link>}
                        {cancelMode && cancelOpen !== order.id && <button type="button" className="order-cancel-open" onClick={() => setCancelOpen(order.id)}>Cancelar pedido</button>}
                    </div>}
                    {cancelMode && cancelOpen === order.id && <CancelPanel order={order} mode={cancelMode} customerId={customer.id} onClose={() => setCancelOpen('')} onDone={() => { setCancelOpen(''); setOrdersVersion(current => current + 1); }} />}
                </article>;
            })}</div>}<PasswordChange /><AccountPrivacy email={customer.email} /></div>
        </div>
    </div><style>{accountStyles}</style></section></StoreLayout>;
};

const accountStyles = `
.account-loading,.account-gate{min-height:65vh;display:grid;place-items:center;text-align:center;padding:50px 20px}.account-gate{align-content:center;gap:13px}.account-gate svg{color:var(--brand-blue)}.account-gate h1{font-size:1.7rem}.account-gate p{max-width:450px}.account-page{min-height:68vh;padding:48px 0 76px}.account-container{max-width:1000px}.account-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin-bottom:28px}.account-hero h1{font-size:2rem;margin:4px 0}.account-hero button,.account-admin-back{display:flex;gap:7px;align-items:center;background:transparent;color:var(--text-dim);border:1px solid var(--border-card);padding:9px 13px;border-radius:9px;cursor:pointer}.account-admin-back{color:var(--brand-blue);font-size:.8rem;font-weight:800}.account-grid{display:grid;grid-template-columns:260px 1fr;gap:22px}.account-profile{padding:27px}.account-avatar{width:54px;height:54px;border-radius:50%;display:grid;place-items:center;background:var(--brand-blue);color:#06202b;font-size:1.35rem;font-weight:800;margin-bottom:18px}.account-profile h2{font-size:1rem}.account-profile p{word-break:break-all;font-size:.86rem;margin:5px 0}.account-profile small{color:var(--text-muted);font-size:.73rem}.account-orders>h2{display:flex;align-items:center;gap:8px;font-size:1.18rem;margin:4px 0 14px}.orders-empty{padding:40px;text-align:center}.orders-empty svg{color:var(--brand-blue)}.orders-empty h3{margin:10px}.orders-empty p{font-size:.86rem;margin-bottom:14px}.orders-empty a{color:var(--brand-blue);font-weight:700}.orders-list{display:grid;gap:12px}.order-card{padding:18px;display:grid;grid-template-columns:1fr auto;gap:6px}.order-card div{display:grid;gap:2px}.order-card span{font-weight:800}.order-card small,.order-card p{color:var(--text-muted);font-size:.76rem}.order-card strong{color:#fff}.order-card p{grid-column:1/-1;margin:0}.order-pay-link{grid-column:1/-1;justify-self:start;display:inline-flex;align-items:center;min-height:40px;margin-top:6px;padding:0 16px;border:1px solid var(--brand-blue);border-radius:10px;background:var(--brand-blue);color:var(--action-ink);font-size:.82rem;font-weight:800}.order-pay-link:hover{background:var(--brand-blue-light);border-color:var(--brand-blue-light)}.order-detail-link{grid-column:1/-1;justify-self:start;margin-top:4px;color:var(--brand-blue);font-size:.82rem;font-weight:700;text-decoration:underline;text-underline-offset:3px}.order-detail-link:hover{color:var(--brand-blue-light)}.order-tracking{color:var(--text-main)!important}.order-links{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px}.order-links .order-detail-link{margin-top:4px}.order-cancel-open{margin-top:4px;padding:0;border:0;background:none;color:var(--text-muted);font-size:.8rem;font-weight:700;text-decoration:underline;text-underline-offset:3px;cursor:pointer}.order-cancel-open:hover{color:#ff9b9b}.order-cancel-status{color:var(--text-main)!important;padding:8px 10px;border-radius:9px;background:rgba(255,255,255,.05);border:1px solid var(--border-subtle)}.order-cancel-status.is-refunded{border-color:rgba(76,217,140,.35)}.order-cancel-status.is-declined{border-color:rgba(255,155,155,.35)}.order-cancel-panel{grid-column:1/-1;display:grid;gap:10px;margin-top:8px;padding:14px;border:1px solid rgba(255,155,155,.3);border-radius:12px;background:rgba(255,90,90,.05)}.order-cancel-panel h3{display:flex;align-items:center;gap:7px;margin:0;font-size:.95rem;color:#fff}.order-cancel-panel p{color:var(--text-dim)!important;font-size:.8rem;line-height:1.5}.order-cancel-panel label{display:grid;gap:5px;font-size:.78rem;font-weight:700;color:var(--text-main)}.order-cancel-panel textarea{border:1px solid var(--border-card);background:rgba(255,255,255,.055);color:var(--text-main);border-radius:10px;padding:9px 11px;font:inherit;resize:vertical}.order-cancel-panel .order-cancel-check{display:flex;align-items:center;gap:8px;font-weight:600}.order-cancel-actions{display:flex;flex-wrap:wrap;gap:8px}.order-cancel-actions button{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 15px;border-radius:10px;border:1px solid var(--border-card);background:transparent;color:var(--text-main);font-weight:700;cursor:pointer}.order-cancel-actions .is-danger{border-color:#e35d5d;background:#e35d5d;color:#fff}.order-cancel-actions button:disabled{opacity:.6;cursor:not-allowed}.order-cancel-panel .spin{animation:order-cancel-spin 1s linear infinite}@keyframes order-cancel-spin{to{transform:rotate(360deg)}}.order-tracking strong{color:var(--brand-blue)}.account-staff-links{display:grid;gap:7px;margin-top:18px;padding-top:16px;border-top:1px solid var(--border-subtle)}.account-staff-links strong{font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}.account-staff-links a{display:flex;align-items:center;gap:7px;color:var(--brand-blue);font-size:.84rem;font-weight:700}.account-staff-links a:hover{color:var(--brand-blue-light)}.account-privacy{margin-top:22px;padding:22px}.account-privacy h2{display:flex;align-items:center;gap:8px;font-size:1.05rem;margin:0 0 8px}.account-privacy p{font-size:.85rem;line-height:1.6;margin:0 0 16px}.account-privacy p a{color:var(--brand-blue);text-decoration:underline;text-underline-offset:3px}.account-privacy div{display:flex;flex-wrap:wrap;gap:10px}.account-privacy div a{display:inline-flex;align-items:center;min-height:42px;padding:0 16px;border:1px solid var(--border-card);border-radius:10px;color:var(--text-main);font-size:.85rem;font-weight:700}.account-privacy div a:hover{border-color:var(--brand-blue)}.account-password{margin-top:22px;padding:22px;display:grid;gap:13px}.account-password h2{display:flex;align-items:center;gap:8px;font-size:1.05rem;margin:0}.account-password label{display:grid;gap:6px;font-size:.82rem;font-weight:700;color:var(--text-main)}.account-password input{border:1px solid var(--border-card);background:rgba(255,255,255,.055);color:var(--text-main);border-radius:10px;padding:11px 13px;outline:none}.account-password input:focus{border-color:var(--brand-blue);box-shadow:0 0 0 3px rgba(34,199,232,.13)}.account-password button{justify-self:start;min-height:42px;padding:0 18px;border:1px solid var(--brand-blue);border-radius:10px;background:var(--brand-blue);color:var(--action-ink);font-weight:800;cursor:pointer}.account-password button:disabled{opacity:.7;cursor:wait}@media(max-width:680px){.account-page{padding:32px 0 56px}.account-hero{align-items:flex-start;flex-direction:column}.account-grid{grid-template-columns:1fr}.account-profile{display:grid;grid-template-columns:auto 1fr;column-gap:14px;align-items:center}.account-avatar{grid-row:span 3;margin:0}.account-admin-back{align-self:stretch;justify-content:center}}
`;

export default AccountPage;
