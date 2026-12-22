import { createElement, useState, useEffect, useCallback, useRef } from 'react';
import { Package, PackageCheck, MessageCircle, LogOut, X, Trash2, RotateCcw, Users, Shield, WalletCards, Eye, UserRound, ShoppingBag, Monitor, FlaskConical, LayoutGrid, Truck, Scale, Download, ChevronDown, Menu as MenuIcon } from 'lucide-react';
import Button from '../components/staff/StaffButton';
import Panel from '../components/staff/StaffPanel';
import StaffFonts from '../components/staff/StaffFonts';
import '../styles/admin-panel.css';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Toaster, toast } from 'sonner';
import AdminProducts from '../components/AdminProducts';
import AdminMaterials from '../components/AdminMaterials';
import AdminOrders from '../components/AdminOrders';
import AdminFinance from '../components/AdminFinance';
import AdminPartners from '../components/AdminPartners';
import AdminPartnerResults from '../components/AdminPartnerResults';
import AdminCustomers from '../components/AdminCustomers';
import AdminCounterAccess from '../components/AdminCounterAccess';
import AdminShipping from '../components/AdminShipping';
import AdminAppInstall from '../components/AdminAppInstall';
import { attachAdminApp, hideInstallCard, installCardHidden, useAdminInstall } from '../lib/adminApp';
import PasswordField from '../components/PasswordField';
import PrescriptionFiles from '../components/PrescriptionFiles';
import { hasAttachments } from '../utils/prescriptionFiles';
import { becameOrder, deletesSoon, hasRetention, retentionText } from '../utils/requestRetention';
import { whatsappLink } from '../utils/counter';
import { getSession, destroySession } from '../utils/security';
import { ensureAdminSession } from '../lib/accountAuth';
import { browserNotificationState, cancellationAlertItems, cancellationAlertText, diffNewPaidOrders, paidOrderAlertText, playOrderAlertChime } from '../utils/orderAlerts';

const auditLabels = {
    add_admin: 'Adicionou administrador', delete_admin: 'Removeu administrador',
    save_account: 'Salvou acesso da equipe', revoke_account: 'Encerrou sessões da equipe', delete_account: 'Excluiu acesso da equipe',
    approve_partner: 'Aprovou parceiro', reject_partner: 'Recusou parceiro',
    create_recipient: 'Criou recebedor', update_recipient: 'Alterou recebedor', settle_recipient_commissions: 'Registrou repasse',
    create_coupon: 'Criou cupom', toggle_coupon: 'Ativou ou pausou cupom', update_coupon_discount: 'Alterou desconto do cupom', save_product_discounts: 'Alterou desconto por produto',
    add_partner_product_credit: 'Concedeu crédito de produtos', record_partner_product_usage: 'Registrou uso de crédito', delete_partner_credit_entry: 'Apagou lançamento de crédito',
    update_request_status: 'Moveu solicitação', delete_request: 'Excluiu solicitação', request_is_order: 'Marcou que o orçamento virou pedido', request_not_order: 'Desmarcou o orçamento que tinha virado pedido', auto_delete_request: 'Apagou orçamento vencido', update: 'Atualizou pedido',
    product_active: 'Tirou ou colocou produto no site', refund_order: 'Estornou pagamento',
    refund_failed: 'Estorno recusado pelo Mercado Pago', refund_extra_payment: 'Estornou pagamento extra', reconcile_order: 'Conferiu pedido no Mercado Pago',
    save_cost_settings: 'Confirmou custos das parcerias', save_product_cost: 'Alterou custo de produto',
    save_partner_terms: 'Alterou regras de parceria', save_partner_delivery: 'Registrou postagens de parceira',
};

// Um menu só para o computador e o celular. `short` é o nome curto da barra de baixo do celular.
const menu = [
    ['Atendimento', [
        ['active', 'Solicitações', MessageCircle, 'Orçamentos'],
        ['orders', 'Pedidos e entregas', PackageCheck, 'Pedidos'],
        ['finance', 'Financeiro', WalletCards, 'Financeiro'],
        ['customers', 'Clientes', UserRound, 'Clientes'],
    ]],
    ['Loja', [
        ['products', 'Produtos', Package],
        ['materials', 'Matérias-primas', FlaskConical],
        ['shipping', 'Frete e entrega', Truck],
    ]],
    ['Parcerias', [
        ['partners', 'Parceiros', Users],
        ['partnerResults', 'Resultado das parcerias', Scale],
    ]],
    ['Equipe e sistema', [
        ['counter', 'Acessos da equipe', Monitor],
        ['admins', 'Administradores', Shield],
        ['trash', 'Lixeira', Trash2],
    ]],
];
const descriptions = {
    active: 'Receitas e pedidos de orçamento recebidos pelo site.',
    orders: 'Acompanhe pagamentos, separação e envios em um só lugar.',
    finance: 'Vendas, taxas, comissões, cupons e repasses.',
    customers: 'Quem compra com frequência, quem está sumindo e com quem falar hoje.',
    products: 'Cadastre, esconda e mude a ordem dos produtos da loja.',
    materials: 'O que aparece na página de ativos do site.',
    shipping: 'Preços e prazos de entrega por cidade e região.',
    partners: 'Analise inscrições, ative cupons e acompanhe o acesso dos parceiros.',
    partnerResults: 'Quanto cada parceira vendeu, quanto recebeu e se está dando lucro ou prejuízo.',
    counter: 'Contas do balcão e do farmacêutico.',
    admins: 'Quem entra neste painel e o que cada um fez.',
    trash: 'Solicitações tiradas da lista. Dá para restaurar ou excluir de vez.',
};
const mobileTabs = menu[0][1];
const sections = menu.flatMap(([, items]) => items);
const icon = (component, size) => createElement(component, { size, 'aria-hidden': true });
const areas = [
    ['/?adminPreview=1', 'Loja', Eye], ['/minha-conta?adminPreview=1', 'Conta do cliente', UserRound], ['/checkout?adminPreview=1', 'Checkout', ShoppingBag],
    ['/parceiros/painel', 'Painel do parceiro', Users], ['/balcaographene', 'Balcão', Monitor], ['/farmaceutico', 'Farmacêutico', FlaskConical], ['/colaboradores', 'Entrada da equipe', LayoutGrid],
];
const inputDate = value => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const Admin = () => {
    const [requests, setRequests] = useState([]);
    const [onlySoon, setOnlySoon] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const areasRef = useRef(null);
    const [view, setView] = useState(localStorage.getItem('admin_view') || 'active');
    const [admins, setAdmins] = useState([]);
    const [auditEntries, setAuditEntries] = useState([]);
    const [newAdminEmail, setNewAdminEmail] = useState('');
    const [newAdminPass, setNewAdminPass] = useState('');
    const [adminEmail, setAdminEmail] = useState(() => String(getSession()?.user || '').toLowerCase());
    const navigate = useNavigate();
    // App do painel no celular: manifesto e service worker só enquanto o /admin está aberto.
    const install = useAdminInstall();
    const [installOpen, setInstallOpen] = useState(() => !installCardHidden());
    const [paidSummary, setPaidSummary] = useState({ count: 0, latest: [], emailConfigured: null });
    const [focusOrderId, setFocusOrderId] = useState('');
    const [ordersRefreshKey, setOrdersRefreshKey] = useState(0);
    const knownPaidIds = useRef(null);
    const knownCancelIds = useRef(null);
    useEffect(() => attachAdminApp(), []);

    const invokeAdmin = useCallback(async (body) => {
        const session = getSession() || await ensureAdminSession();
        if (!session) {
            navigate('/login');
            throw new Error('Sua sessão administrativa expirou. Entre novamente.');
        }
        const { data, error } = await supabase.functions.invoke('admin-orders', {
            body,
            headers: { 'x-admin-token': session.token },
        });
        let payload = data;
        if (error && !payload && error.context?.json) {
            try { payload = await error.context.json(); } catch { /* Resposta sem JSON. */ }
        }
        if (error || payload?.error) throw new Error(payload?.error || error?.message || 'Não foi possível concluir a solicitação.');
        return payload;
    }, [navigate]);

    const fetchRequests = useCallback(async () => {
        try {
            const data = await invokeAdmin({ action: 'list_requests' });
            const rows = data.requests || [];
            const filtered = rows.filter(req => {
                const status = req.status || 'active';
                return view === 'active' ? status !== 'trash' : status === 'trash';
            });
            setRequests(filtered);
        } catch (error) {
            console.error('Error fetching requests:', error);
            toast.error(error.message || 'Erro ao carregar solicitações.');
        }
    }, [invokeAdmin, view]);

    useEffect(() => {
        localStorage.setItem('admin_view', view);
    }, [view]);

    useEffect(() => {
        let active = true;
        ensureAdminSession().then(session => {
            if (!active) return;
            if (!session) navigate('/login');
            else setAdminEmail(String(session.user || '').toLowerCase());
        });
        return () => { active = false; };
    }, [navigate]);

    useEffect(() => {
        if (view === 'active' || view === 'trash') {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- só altera o estado depois do await.
            fetchRequests();
            const refreshTimer = window.setInterval(fetchRequests, 60_000);
            return () => window.clearInterval(refreshTimer);
        }
        return undefined;
    }, [view, fetchRequests]);

    const openPaidOrder = useCallback(orderId => {
        setFocusOrderId(orderId);
        setView('orders');
        setMenuOpen(false);
    }, []);

    // Aviso de pedido pago em tempo real no painel (desktop e app no celular).
    const checkPaidOrders = useCallback(async () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        const session = getSession();
        if (!session?.token) return;
        try {
            const { data, error } = await supabase.functions.invoke('admin-orders', {
                body: { action: 'paid_orders_summary' },
                headers: { 'x-admin-token': session.token },
            });
            if (error || !data || data.error) return;
            const latest = Array.isArray(data.latest) ? data.latest : [];
            const { nextIds, added } = diffNewPaidOrders(knownPaidIds.current, latest);
            knownPaidIds.current = nextIds;
            setPaidSummary({
                count: Number(data.count || 0),
                latest,
                emailConfigured: typeof data.emailConfigured === 'boolean' ? data.emailConfigured : null,
            });
            const cancelItems = cancellationAlertItems(data.cancellations);
            const cancelDiff = diffNewPaidOrders(knownCancelIds.current, cancelItems);
            knownCancelIds.current = cancelDiff.nextIds;
            if (cancelDiff.added.length) {
                if (!added.length) playOrderAlertChime();
                if (!added.length) setOrdersRefreshKey(current => current + 1);
                cancelDiff.added.slice(0, 3).forEach(item => {
                    const alert = cancellationAlertText(item);
                    toast.warning(alert.title, {
                        description: alert.description,
                        duration: 20000,
                        action: { label: 'Ver pedido', onClick: () => openPaidOrder(item.orderId) },
                    });
                    if (browserNotificationState() === 'granted') {
                        try {
                            const nativeAlert = new window.Notification(alert.title, { body: alert.description, tag: `graphene-cancel-${item.id}` });
                            nativeAlert.onclick = () => { window.focus(); openPaidOrder(item.orderId); };
                        } catch { /* Notificação do aparelho é opcional. */ }
                    }
                });
            }
            if (added.length) {
                playOrderAlertChime();
                setOrdersRefreshKey(current => current + 1);
                added.slice(0, 3).forEach(order => {
                    const alert = paidOrderAlertText(order);
                    toast.success(alert.title, {
                        description: alert.description,
                        duration: 15000,
                        action: { label: 'Ver pedido', onClick: () => openPaidOrder(order.id) },
                    });
                    if (browserNotificationState() === 'granted') {
                        try {
                            const nativeAlert = new window.Notification(alert.title, { body: alert.description, tag: `graphene-order-${order.id}` });
                            nativeAlert.onclick = () => { window.focus(); openPaidOrder(order.id); };
                        } catch { /* Notificação do aparelho é opcional. */ }
                    }
                });
            }
        } catch { /* Consulta periódica silenciosa para não incomodar quando a internet oscila. */ }
    }, [openPaidOrder]);

    useEffect(() => {
        const start = window.setTimeout(checkPaidOrders, 400);
        const timer = window.setInterval(checkPaidOrders, 30_000);
        const onVisible = () => { if (document.visibilityState === 'visible') checkPaidOrders(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.clearTimeout(start);
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [checkPaidOrders]);

    useEffect(() => {
        const previous = document.title;
        if (paidSummary.count > 0) {
            document.title = `(${paidSummary.count}) ${paidSummary.count === 1 ? 'Pedido pago' : 'Pedidos pagos'} · Graphène Admin`;
        }
        return () => { document.title = previous; };
    }, [paidSummary.count]);

    const fetchAdmins = useCallback(async () => {
        try {
            const [data, audit] = await Promise.all([invokeAdmin({ action: 'list_admins' }), invokeAdmin({ action: 'list_audit' })]);
            setAdmins(data.admins || []);
            setAuditEntries(audit.entries || []);
        } catch {
            toast.error('Erro ao carregar administradores');
        }
    }, [invokeAdmin]);

    useEffect(() => {
        if (view === 'admins') {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- só altera o estado depois do await.
            fetchAdmins();
        }
    }, [view, fetchAdmins]);

    const updateStatus = async (id, newStatus) => {
        try {
            await invokeAdmin({ action: 'update_request_status', requestId: id, status: newStatus });

            setRequests(prev => prev.filter(req => req.id !== id));
            toast.success(newStatus === 'trash' ? 'Movido para lixeira' : 'Restaurado com sucesso');

        } catch (error) {
            console.error('Error updating status:', error);
            toast.error('Erro ao atualizar status: ' + (error.message || 'Erro desconhecido'));
        }
    };

    const markOrder = async (request, isOrder) => {
        if (!isOrder && !confirm(`Desmarcar? ${retentionText({ apagar_em: request.apagar_em })}`)) return;
        try {
            const { request: saved } = await invokeAdmin({ action: 'request_order', requestId: request.id, isOrder });
            setRequests(prev => prev.map(req => req.id === request.id ? { ...req, ...saved } : req));
            toast.success(isOrder ? 'Marcado: a solicitação e a receita ficam guardadas.' : 'Desmarcado.');
        } catch (error) {
            console.error('Error marking request:', error);
            toast.error('Não foi possível salvar. Tente de novo.');
        }
    };

    const deleteForever = async (id) => {
        if (!confirm('Tem certeza? Isso apagará a solicitação e os arquivos permanentemente.')) return;

        try {
            await invokeAdmin({ action: 'delete_request', requestId: id });

            setRequests(prev => prev.filter(req => req.id !== id));
            toast.success('Excluído permanentemente.');
        } catch (error) {
            console.error('Error deleting:', error);
            toast.error('Erro ao excluir: ' + (error.message || 'Erro desconhecido'));
        }
    };

    const addAdminErrors = {
        admin_exists: 'Esse e-mail já é administrador.',
        invalid_admin: 'Confira o e-mail. A senha inicial, se preenchida, precisa ter de 10 a 128 caracteres.',
        password_required: 'Esse e-mail ainda não tem conta no site. Defina uma senha inicial para criar a conta.',
        existing_account_needs_password: 'Esse e-mail já tem conta com senha própria. Por segurança, defina uma senha inicial: a senha antiga deixa de valer.',
        invalid_password: 'O Supabase recusou essa senha. Use uma senha mais forte (10 caracteres ou mais).',
    };
    const handleAddAdmin = async (e) => {
        e.preventDefault();
        const email = newAdminEmail.trim().toLowerCase();
        if (!email) return toast.error('Informe o e-mail do novo administrador');
        if (newAdminPass && newAdminPass.length < 10) return toast.error('Use uma senha com pelo menos 10 caracteres');
        try {
            const data = await invokeAdmin({ action: 'add_admin', email, password: newAdminPass });
            toast.success(data.created ? 'Administrador adicionado e conta criada com a senha inicial.' : 'Administrador adicionado. Ele entra com a conta que já tem no site.');
            setNewAdminEmail('');
            setNewAdminPass('');
            fetchAdmins();
        } catch (error) {
            toast.error(addAdminErrors[error.message] || 'Erro ao adicionar administrador');
        }
    };

    const handleDeleteAdmin = async (id) => {
        if (!confirm('Remover este administrador?')) return;
        const session = getSession();
        const { data, error } = await supabase.functions.invoke('admin-orders', {
            body: { action: 'delete_admin', adminId: id }, headers: { 'x-admin-token': session?.token || '' }
        });
        if (error || data?.error) toast.error(data?.error === 'protected_admin' ? 'Não é possível remover o próprio acesso ou o último administrador' : 'Erro ao remover');
        else {
            toast.success('Admin removido');
            fetchAdmins();
        }
    };

    // Login único: sair do painel também sai da conta do site neste navegador.
    const handleLogout = useCallback(async () => {
        const session = getSession();
        if (session?.token) {
            supabase.functions.invoke('admin-orders', {
                body: { action: 'logout' },
                headers: { 'x-admin-token': session.token }
            }).catch(() => {});
        }
        destroySession();
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        navigate('/login');
    }, [navigate]);

    // Token do painel vencido: o login renova sozinho se a conta do site continuar conectada.
    const handleUnauthorized = useCallback(() => {
        destroySession();
        navigate('/login');
    }, [navigate]);

    const openView = id => { setView(id); setMenuOpen(false); };

    // Menu do celular e lista de áreas: Esc ou um toque fora fecham.
    useEffect(() => {
        const close = event => {
            if (event.type === 'keydown' ? event.key === 'Escape' : !areasRef.current?.contains(event.target)) areasRef.current?.removeAttribute('open');
            if (event.type === 'keydown' && event.key === 'Escape') setMenuOpen(false);
        };
        document.addEventListener('keydown', close);
        document.addEventListener('pointerdown', close);
        return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', close); };
    }, []);

    // Orçamentos a até 30 dias da exclusão automática, para a equipe conferir antes.
    const soonRequests = view === 'active' ? requests.filter(req => deletesSoon(req)) : [];
    const shownRequests = onlySoon && soonRequests.length ? soonRequests : requests;

    return (
        <div className="admin-container gx">
            <StaffFonts />
            <div className="mobile-header">
                <div className="admin-brand">
                    <div className="admin-brand-copy"><strong>Graphène</strong><span>Painel da farmácia</span></div>
                </div>
                <div className="admin-mobile-actions">
                    {install.offer && <button type="button" className="admin-install-btn" onClick={() => setInstallOpen(true)} aria-label="Instalar o app do painel"><Download size={16} aria-hidden="true" /> App</button>}
                    <Button variant="ghost" className="gx-btn-icon" onClick={handleLogout} title="Sair" aria-label="Sair"><LogOut size={19} aria-hidden="true" /></Button>
                </div>
            </div>
            <nav className="bottom-nav" aria-label="Atalhos do painel">
                {mobileTabs.map(([id, , symbol, short]) => (
                    <button key={id} type="button" className={`nav-item ${view === id ? 'active' : ''}`} aria-pressed={view === id} onClick={() => openView(id)}>
                        {icon(symbol, 20)}
                        <span>{short}</span>
                        {id === 'orders' && paidSummary.count > 0 && <b className="admin-nav-badge" aria-label={`${paidSummary.count} pagos aguardando preparo`}>{paidSummary.count}</b>}
                    </button>
                ))}
                <button type="button" className={`nav-item ${mobileTabs.some(([id]) => id === view) ? '' : 'active'}`} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
                    <MenuIcon size={20} aria-hidden="true" />
                    <span>Menu</span>
                </button>
            </nav>

            {menuOpen && <button type="button" className="admin-menu-backdrop" aria-label="Fechar menu" onClick={() => setMenuOpen(false)} />}
            <aside className={`admin-sidebar ${menuOpen ? 'open' : ''}`}>
                <div className="admin-brand">
                    <div className="admin-brand-copy"><strong>Graphène</strong><span>Painel da farmácia</span></div>
                    <Button variant="ghost" className="gx-btn-icon admin-menu-close" onClick={() => setMenuOpen(false)} aria-label="Fechar menu"><X size={20} aria-hidden="true" /></Button>
                </div>
                <nav className="admin-nav" aria-label="Seções do painel">
                    {menu.map(([group, items]) => (
                        <div key={group} className="admin-nav-group">
                            <span className="admin-nav-label">{group}</span>
                            {items.map(([id, label, symbol]) => (
                                <button key={id} type="button" data-view={id} className={`admin-nav-link ${view === id ? 'active' : ''}`} aria-current={view === id ? 'page' : undefined} onClick={() => openView(id)}>
                                    {icon(symbol, 17)} {label}
                                    {id === 'orders' && paidSummary.count > 0 && <b className="admin-nav-badge" aria-label={`${paidSummary.count} pagos aguardando preparo`}>{paidSummary.count}</b>}
                                </button>
                            ))}
                        </div>
                    ))}
                    <div className="admin-nav-group admin-nav-areas">
                        <span className="admin-nav-label">Abrir outra área</span>
                        {areas.map(([to, label, symbol]) => <Link key={to} className="admin-nav-link" to={to}>{icon(symbol, 17)} {label}</Link>)}
                    </div>
                </nav>
                <div className="admin-sidebar-footer"><button type="button" className="admin-nav-link admin-logout" onClick={handleLogout}><LogOut size={17} aria-hidden="true" /> Sair</button></div>
            </aside>

            {/* Main Content */}
            <main className="admin-main">
                <div className="admin-content">
                <Toaster position="top-right" richColors />
                {install.offer && installOpen && adminEmail && <AdminAppInstall
                    install={install}
                    onClose={() => { hideInstallCard(); setInstallOpen(false); }}
                    onInstalled={() => setInstallOpen(false)}
                />}
                <header className="admin-page-header">
                    <div className="admin-page-heading">
                        <h1 className="admin-page-title">{sections.find(([id]) => id === view)?.[1] || 'Painel'}</h1>
                        <p className="admin-page-copy">{descriptions[view]}</p>
                    </div>
                    <div className="admin-header-actions">
                        <details className="admin-areas" ref={areasRef}>
                            <summary className="gx-btn gx-btn-outline">Abrir outra área <ChevronDown size={16} aria-hidden="true" /></summary>
                            <nav className="admin-areas-list" aria-label="Visualização das áreas do site">
                                {areas.map(([to, label, symbol]) => <Link key={to} to={to}>{icon(symbol, 16)} {label}</Link>)}
                            </nav>
                        </details>
                        <a className="gx-btn gx-btn-outline" href="/">Ver site</a>
                    </div>
                </header>

                {view === 'orders' ? (
                    <AdminOrders
                        onUnauthorized={handleUnauthorized}
                        focusOrderId={focusOrderId}
                        onFocusHandled={() => setFocusOrderId('')}
                        refreshSignal={ordersRefreshKey}
                        emailConfigured={paidSummary.emailConfigured}
                        onOrdersChanged={checkPaidOrders}
                    />
                ) : view === 'counter' ? (
                    <AdminCounterAccess onUnauthorized={handleUnauthorized} />
                ) : view === 'finance' ? (
                    <AdminFinance onUnauthorized={handleUnauthorized} />
                ) : view === 'products' ? (
                    <AdminProducts />
                ) : view === 'materials' ? (
                    <AdminMaterials />
                ) : view === 'shipping' ? (
                    <AdminShipping onUnauthorized={handleUnauthorized} />
                ) : view === 'partners' ? (
                    <AdminPartners onUnauthorized={handleUnauthorized} />
                ) : view === 'partnerResults' ? (
                    <AdminPartnerResults onUnauthorized={handleUnauthorized} />
                ) : view === 'customers' ? (
                    <AdminCustomers onUnauthorized={handleUnauthorized} />
                ) : view === 'admins' ? (
                    <div className="admin-settings-stack">
                        <Panel>
                            <div className="gx-panel-head"><strong>Novo administrador</strong><span>Entra com o e-mail, em todas as áreas do site</span></div>
                            <form className="admin-admin-form" onSubmit={handleAddAdmin}>
                                <div className="admin-admin-field">
                                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>E-mail</label>
                                    <input type="email" autoComplete="off" required value={newAdminEmail} onChange={e => setNewAdminEmail(e.target.value)} placeholder="pessoa@exemplo.com" />
                                </div>
                                <div className="gx-field"><label className="gx-label" htmlFor="admin-new-password">Senha inicial</label><PasswordField id="admin-new-password" autoComplete="new-password" minLength={10} maxLength={128} value={newAdminPass} onChange={e => setNewAdminPass(e.target.value)} placeholder="Mínimo de 10 caracteres" /></div>
                                <Button type="submit" variant="primary" className="admin-admin-submit">Adicionar administrador</Button>
                            </form>
                            <p className="gx-help" style={{ marginTop: 14 }}>A senha é obrigatória se a pessoa ainda não tiver conta ou se já usar senha; quem entra só com Google não precisa. Quem já tem conta no site continua com a própria senha ou com o Google. Se você preencher a senha para uma conta que já existe, ela passa a ser a nova senha dessa conta. Cada um troca a própria senha em <Link to="/minha-conta">Minha conta</Link>.</p>
                        </Panel>

                        <Panel>
                            <div className="gx-panel-head"><strong>Administradores</strong><span>{admins.filter(admin => admin.email).length} com acesso por e-mail</span></div>
                            <ul className="gx-rows">
                                {admins.map(admin => (
                                    <li key={admin.id} className="admin-admin-row">
                                        <span>{admin.email || <>{admin.username} <small>· login antigo sem e-mail, não entra mais</small></>}{admin.email && admin.email === adminEmail && <small> · você</small>}</span>
                                        {admin.email !== adminEmail && <Button variant="danger" size="sm" onClick={() => handleDeleteAdmin(admin.id)}>Remover</Button>}
                                    </li>
                                ))}
                            </ul>
                        </Panel>

                        <Panel>
                            <div className="gx-panel-head"><strong>Registro de ações</strong><span>Últimas 100 ações sensíveis</span></div>
                            {auditEntries.length === 0 ? <p className="gx-empty">Nenhuma ação registrada ainda.</p> : (
                                <ul className="gx-rows">
                                    {auditEntries.map(entry => (
                                        <li key={entry.id} className="admin-audit-row">
                                            <strong>{auditLabels[entry.action] || entry.action}</strong>
                                            {entry.target && <span> · {entry.target}</span>}
                                            {entry.details?.passwordSet && <span> · senha definida</span>}
                                            <small>{entry.actor} · {new Date(entry.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</small>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Panel>
                    </div>
                ) : (
                    <Panel>
                        <div className="gx-panel-head"><strong>{view === 'active' ? 'Recebidas pelo site' : 'Itens na lixeira'}</strong><span>{requests.length} {requests.length === 1 ? 'registro' : 'registros'}</span></div>
                        {soonRequests.length > 0 && (
                            <div className="admin-request-soon gx-note is-warn">
                                <span><strong>{soonRequests.length} {soonRequests.length === 1 ? 'orçamento será apagado' : 'orçamentos serão apagados'} nos próximos 30 dias.</strong> Marque “Virou pedido” nos que viraram venda, para guardar a receita.</span>
                                <Button variant="outline" size="sm" type="button" onClick={() => setOnlySoon(value => !value)}>{onlySoon ? 'Ver todos' : 'Ver só esses'}</Button>
                            </div>
                        )}
                        {requests.length === 0 ? <p className="gx-empty">{view === 'active' ? 'Nenhuma solicitação encontrada.' : 'Lixeira vazia.'}</p> : (
                            <ul className="admin-request-list">
                                {shownRequests.map(req => (
                                    <li key={req.id} className="admin-request-row">
                                        <div className="request-item-header">
                                            <div>
                                                <strong>{req.nome_cliente}</strong>
                                                <time dateTime={req.created_at}>{inputDate(req.created_at)}</time>
                                            </div>
                                            <div className="request-item-actions">
                                                {view === 'active' ? (
                                                    <>
                                                        <a className="gx-btn gx-btn-outline" href={whatsappLink(req.whatsapp) || undefined} target="_blank" rel="noopener noreferrer" title={whatsappLink(req.whatsapp) ? `WhatsApp ${req.whatsapp}` : `Número inválido: ${req.whatsapp || 'não informado'}`} onClick={e => { if (!whatsappLink(req.whatsapp)) { e.preventDefault(); toast.error(`Número de WhatsApp inválido: ${req.whatsapp || 'não informado'}`); } }}>
                                                            <MessageCircle size={17} aria-hidden="true" /> WhatsApp
                                                        </a>
                                                        <Button variant="ghost" className="gx-btn-icon" onClick={() => updateStatus(req.id, 'trash')} title="Mover para a lixeira" aria-label={`Mover ${req.nome_cliente} para a lixeira`}><Trash2 size={18} aria-hidden="true" /></Button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Button variant="outline" onClick={() => updateStatus(req.id, 'active')}><RotateCcw size={16} aria-hidden="true" /> Restaurar</Button>
                                                        <Button variant="danger" onClick={() => deleteForever(req.id)}><X size={16} aria-hidden="true" /> Excluir</Button>
                                                    </>
                                                )}
                                            </div>
                                        </div>

                                        {hasRetention(req) && (
                                            <div className="admin-request-retention">
                                                <span className={becameOrder(req) ? 'is-order' : deletesSoon(req) ? 'is-soon' : ''}>{retentionText(req)}</span>
                                                <Button variant={becameOrder(req) ? 'ghost' : 'outline'} size="sm" type="button" onClick={() => markOrder(req, !becameOrder(req))}>{becameOrder(req) ? 'Desmarcar' : <><PackageCheck size={15} aria-hidden="true" /> Virou pedido</>}</Button>
                                            </div>
                                        )}

                                        {hasAttachments(req.arquivo_url) && (
                                            <PrescriptionFiles
                                                clientName={req.nome_cliente}
                                                loadFiles={async () => (await invokeAdmin({ action: 'get_request_files', requestId: req.id })).files || []}
                                            />
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                )}
                </div>
            </main>
        </div>
    );
};

export default Admin;
