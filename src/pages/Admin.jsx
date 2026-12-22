import { useState, useEffect, useCallback, useRef } from 'react';
import { Package, PackageCheck, MessageCircle, FileText, LogOut, X, Trash2, RotateCcw, Archive, ArrowLeft, Users, Shield, ExternalLink, WalletCards, Eye, UserRound, ShoppingBag, Monitor, FlaskConical, LayoutGrid, Truck, Scale, Download } from 'lucide-react';
import Button from '../components/Button';
import Card from '../components/Card';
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

const Admin = () => {
    const [requests, setRequests] = useState([]);
    const [onlySoon, setOnlySoon] = useState(false);
    const [expandedId, setExpandedId] = useState(null);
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
        setExpandedId(null);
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

    // Orçamentos a até 30 dias da exclusão automática, para a equipe conferir antes.
    const soonRequests = view === 'active' ? requests.filter(req => deletesSoon(req)) : [];
    const shownRequests = onlySoon && soonRequests.length ? soonRequests : requests;

    return (
        <div className="admin-container">
            <style>{`
                .admin-container {
                    display: grid;
                    grid-template-columns: 272px minmax(0, 1fr);
                    min-height: 100vh;
                    background: radial-gradient(circle at 78% -12%, rgba(34, 199, 232, .11), transparent 28rem), #071018;
                }
                .admin-sidebar {
                    padding: 24px 16px 18px;
                    display: flex;
                    flex-direction: column;
                    height: 100vh;
                    position: sticky;
                    top: 0;
                    border-right: 1px solid rgba(203, 213, 225, .10);
                    background: linear-gradient(180deg, rgba(12, 22, 35, .98), rgba(7, 16, 27, .98));
                    box-shadow: 16px 0 44px rgba(0, 0, 0, .18);
                    z-index: 2;
                }
                .admin-brand { display:flex; align-items:center; gap:11px; padding:4px 10px 26px; }
                .admin-brand-mark { display:grid; place-items:center; width:35px; height:35px; border-radius:11px; background:linear-gradient(135deg, #22c7e8, #24d39a); color:#031319; font-weight:900; font-size:.78rem; letter-spacing:-1px; box-shadow:0 8px 24px rgba(34,199,232,.22); }
                .admin-brand-copy { display:grid; gap:1px; }
                .admin-brand-copy strong { font-family:var(--font-heading); font-size:1rem; letter-spacing:.05em; }
                .admin-brand-copy span { color:var(--text-subtle); font-size:.67rem; font-weight:700; letter-spacing:.1em; }
                .admin-nav { display:grid; gap:5px; flex:1; align-content:start; }
                .admin-nav-label { color:#60728a; font-size:.63rem; font-weight:800; letter-spacing:.14em; margin:12px 10px 6px; }
                .admin-nav-link { justify-content:flex-start!important; width:100%; min-height:44px; padding:10px 12px!important; border-radius:10px!important; background:transparent!important; border:1px solid transparent!important; color:#9fafc1!important; box-shadow:none!important; font-size:.86rem!important; }
                .admin-nav-link:hover { background:rgba(255,255,255,.055)!important; color:#fff!important; transform:none!important; }
                .admin-nav-link.active { background:linear-gradient(90deg, rgba(34,199,232,.17), rgba(34,199,232,.04))!important; border-color:rgba(34,199,232,.18)!important; color:#8ce8f8!important; box-shadow:inset 3px 0 0 #22c7e8!important; }
                .admin-nav-link.active svg { color:#22c7e8; }
                .admin-nav-badge { margin-left:auto; min-width:21px; height:21px; padding:0 6px; border-radius:999px; display:inline-grid; place-items:center; background:#22c7e8; color:#031319; font-size:.68rem; font-weight:900; line-height:1; font-variant-numeric:tabular-nums; }
                .nav-item .admin-nav-badge { margin-left:2px; min-width:18px; height:18px; padding:0 5px; font-size:.63rem; }
                .admin-sidebar-footer { border-top:1px solid rgba(203,213,225,.09); padding:15px 4px 0; }
                .admin-logout { width:100%; justify-content:flex-start!important; padding:10px 12px!important; border-radius:10px!important; color:#9fafc1!important; background:transparent!important; border:1px solid transparent!important; box-shadow:none!important; }
                .admin-logout:hover { color:#fda4af!important; background:rgba(251,113,133,.08)!important; transform:none!important; }
                .lg-hidden { display:none; }
                .lg-visible { display:block; }
                .admin-main { min-width:0; height:100vh; overflow-y:auto; padding:clamp(28px, 4vw, 58px); scrollbar-width:thin; scrollbar-color:rgba(148,163,184,.28) transparent; }
                .admin-content { width:min(100%, 1370px); margin:0 auto; }
                .admin-page-header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-end; gap:22px; padding:0 0 28px; margin-bottom:26px; border-bottom:1px solid rgba(203,213,225,.09); }
                .admin-page-heading { display:grid; gap:8px; }
                .admin-eyebrow { color:#67dcf3; font-size:.68rem; font-weight:800; letter-spacing:.14em; }
                .admin-page-title { font-size:clamp(1.7rem, 3vw, 2.45rem)!important; font-weight:800; letter-spacing:-.045em; color:#f8fafc; }
                .admin-page-copy { color:#8fa0b6; font-size:.86rem; }
                .admin-header-actions { display:flex; align-items:center; gap:10px; }
                .admin-site-link { min-height:40px!important; padding:9px 14px!important; border-radius:9px!important; font-size:.78rem!important; }
                .admin-role { color:#73849a; border:1px solid rgba(203,213,225,.12); padding:7px 9px; border-radius:7px; font-size:.63rem; font-weight:800; letter-spacing:.1em; }
                .admin-preview-links { flex-basis:100%; display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:7px; margin-top:14px; padding-top:14px; border-top:1px solid rgba(203,213,225,.08); }
                .admin-preview-links span { margin-right:3px; color:#71849a; font-size:.65rem; font-weight:800; letter-spacing:.1em; text-transform:uppercase; }
                .admin-preview-links a { display:inline-flex; align-items:center; gap:5px; min-height:30px; padding:6px 9px; border:1px solid rgba(103,220,243,.18); border-radius:7px; color:#a9eaf4; background:rgba(34,199,232,.045); font-size:.7rem; font-weight:800; }
                .admin-preview-links a:hover { border-color:rgba(103,220,243,.45); background:rgba(34,199,232,.11); color:#fff; }
                .admin-main .lux-product-card { padding:22px; border:1px solid rgba(203,213,225,.11); border-radius:15px; background:linear-gradient(145deg,rgba(18,31,47,.92),rgba(10,20,33,.92)); box-shadow:0 10px 26px rgba(0,0,0,.15); overflow:hidden; }
                .admin-main .lux-product-card:hover { border-color:rgba(103,220,243,.28); transform:none; box-shadow:0 12px 30px rgba(0,0,0,.2); }
                .admin-section-heading { display:flex; align-items:center; justify-content:space-between; gap:12px; padding-bottom:16px; margin-bottom:3px; border-bottom:1px solid rgba(203,213,225,.09); }
                .admin-section-heading strong { font-family:var(--font-heading); font-size:1rem; }
                .admin-section-heading span { color:#7f91a7; font-size:.75rem; }
                .admin-request-list { display:grid; gap:2px; }
                .admin-request-row { border-bottom:1px solid rgba(203,213,225,.08)!important; padding:0!important; transition:background .18s ease; }
                .admin-request-row:last-child { border-bottom:0!important; }
                .admin-request-row:hover { background:rgba(255,255,255,.024); }
                .admin-request-retention,.admin-request-soon { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px 14px; font-size:.82rem; color:#9fb0c3; }
                .admin-request-retention { padding:0 1rem .9rem; }
                .admin-request-retention .is-order { color:#7fe0b0; }
                .admin-request-retention .is-soon { color:#ffc56b; }
                .admin-request-soon { margin:14px 0 6px; padding:12px 14px; border:1px solid rgba(255,197,107,.35); border-radius:10px; background:rgba(255,197,107,.07); color:#e8d3ac; }
                .admin-request-soon strong { color:#ffc56b; }
                .admin-request-soon span { flex:1 1 260px; }
                .admin-request-retention button,.admin-request-soon button { display:inline-flex; align-items:center; gap:6px; min-height:36px; padding:7px 12px; border:1px solid rgba(103,220,243,.28); border-radius:8px; background:rgba(34,199,232,.06); color:#a9eaf4; font:inherit; font-weight:700; cursor:pointer; }
                .admin-request-retention button:hover,.admin-request-soon button:hover { border-color:rgba(103,220,243,.55); color:#fff; }
                .admin-settings-stack { display:grid!important; max-width:900px; gap:18px!important; }
                .admin-admin-form { display:grid!important; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px!important; align-items:end!important; }
                .admin-admin-field { min-width:0; }
                .admin-admin-field input { min-height:46px; }
                .admin-admin-submit { grid-column:span 2; width:max-content; min-width:190px; margin-top:2px!important; }
                .mobile-header,.bottom-nav { display:none; }
                @media (max-width:1024px) {
                    .admin-container { display:block; }
                    .admin-sidebar { display:none; }
                    .mobile-header { display:flex; align-items:center; justify-content:space-between; gap:12px; position:sticky; top:0; z-index:20; padding:13px 16px; background:rgba(7,16,27,.94); backdrop-filter:blur(18px); border-bottom:1px solid rgba(203,213,225,.1); }
                    .mobile-header .admin-brand { padding:0; }
                    .mobile-header .admin-brand-mark { width:30px; height:30px; border-radius:9px; font-size:.65rem; }
                    .mobile-header .admin-brand-copy strong { font-size:.9rem; }
                    .bottom-nav { display:flex; position:sticky; top:60px; z-index:19; overflow-x:auto; gap:7px; padding:9px 16px 10px; background:rgba(7,16,27,.94); backdrop-filter:blur(18px); border-bottom:1px solid rgba(203,213,225,.09); scrollbar-width:none; }
                    .bottom-nav::-webkit-scrollbar { display:none; }
                    .nav-item { flex:0 0 auto; display:flex; align-items:center; gap:6px; padding:8px 10px; border:1px solid transparent; border-radius:9px; color:#8fa0b6; font-size:.72rem; font-weight:700; white-space:nowrap; cursor:pointer; }
                    .nav-item.active { color:#8ce8f8; background:rgba(34,199,232,.12); border-color:rgba(34,199,232,.19); }
                    .nav-item:last-child { color:#fda4af; margin-left:auto; }
                    .nav-item svg { width:16px; height:16px; }
                    .admin-main { height:auto; min-height:calc(100vh - 108px); overflow:visible; padding:24px 16px 40px; }
                    .admin-page-header { align-items:flex-start; margin-bottom:20px; padding-bottom:20px; }
                    .admin-role { display:none; }
                    .request-item-header { flex-direction:column; align-items:flex-start!important; gap:.75rem!important; }
                    .request-item-actions { width:100%; justify-content:flex-start; gap:.5rem!important; }
                    .request-item-actions > * { flex:1; }
                    .admin-main .lux-product-card { padding:16px; border-radius:13px; }
                    .admin-settings-stack { max-width:none; }
                    .admin-admin-form { grid-template-columns:1fr; }
                    .admin-admin-submit { grid-column:auto; width:100%; }
                }
                @media (max-width:560px) {
                    .admin-page-header { flex-direction:column; gap:15px; }
                    .admin-header-actions { width:100%; justify-content:space-between; }
                    .admin-page-title { font-size:1.65rem!important; }
                    .admin-site-link { flex:1; justify-content:center!important; }
                    .admin-preview-links { width:100%; justify-content:flex-start; margin-top:0; }
                    .admin-preview-links span { width:100%; margin:0 0 2px; }
                    .lg-visible { display:none; }
                }
            `}</style>

            <div className="mobile-header">
                <div className="admin-brand">
                    <span className="admin-brand-mark">G</span>
                    <div className="admin-brand-copy"><strong>GRAPHÈNE</strong><span>PAINEL OPERACIONAL</span></div>
                </div>
                <div className="admin-mobile-actions">
                    {install.offer && <button type="button" className="admin-install-btn" onClick={() => setInstallOpen(true)} aria-label="Instalar o app do painel"><Download size={16} aria-hidden="true" /> App</button>}
                    <Button variant="ghost" onClick={handleLogout} style={{ padding: '7px', color: '#fda4af' }} title="Sair"><LogOut size={19} /></Button>
                </div>
            </div>

            <nav className="bottom-nav">
                <div className={`nav-item ${view === 'active' ? 'active' : ''}`} onClick={() => setView('active')}>
                    <MessageCircle size={22} />
                    <span>Orçamentos</span>
                </div>
                <div className={`nav-item ${view === 'orders' ? 'active' : ''}`} onClick={() => setView('orders')}>
                    <PackageCheck size={22} />
                    <span>Pedidos</span>
                    {paidSummary.count > 0 && <b className="admin-nav-badge" aria-label={`${paidSummary.count} pagos aguardando preparo`}>{paidSummary.count}</b>}
                </div>
                <div className={`nav-item ${view === 'finance' ? 'active' : ''}`} onClick={() => setView('finance')}>
                    <WalletCards size={22} />
                    <span>Financeiro</span>
                </div>
                <button type="button" className={`nav-item ${view === 'customers' ? 'active' : ''}`} style={{ background: 'none', border: 0, font: 'inherit' }} aria-pressed={view === 'customers'} onClick={() => setView('customers')}>
                    <UserRound size={22} />
                    <span>Clientes</span>
                </button>
                <div className={`nav-item ${view === 'products' ? 'active' : ''}`} onClick={() => setView('products')}>
                    <Package size={22} />
                    <span>Produtos</span>
                </div>
                <button type="button" className={`nav-item ${view === 'materials' ? 'active' : ''}`} style={{ background: 'none', border: 0, font: 'inherit' }} aria-pressed={view === 'materials'} onClick={() => setView('materials')}>
                    <FlaskConical size={22} />
                    <span>Matérias-primas</span>
                </button>
                <div className={`nav-item ${view === 'shipping' ? 'active' : ''}`} onClick={() => setView('shipping')}>
                    <Truck size={22} />
                    <span>Frete</span>
                </div>
                <div className={`nav-item ${view === 'admins' ? 'active' : ''}`} onClick={() => setView('admins')}>
                    <Users size={22} />
                    <span>Time</span>
                </div>
                <div className={`nav-item ${view === 'counter' ? 'active' : ''}`} onClick={() => setView('counter')}>
                    <Monitor size={22} />
                    <span>Balcão</span>
                </div>
                <div className={`nav-item ${view === 'partners' ? 'active' : ''}`} onClick={() => setView('partners')}>
                    <Users size={22} />
                    <span>Parceiros</span>
                </div>
                <button type="button" className={`nav-item ${view === 'partnerResults' ? 'active' : ''}`} style={{ background: 'none', border: 0, font: 'inherit' }} aria-pressed={view === 'partnerResults'} onClick={() => setView('partnerResults')}>
                    <Scale size={22} />
                    <span>Resultados</span>
                </button>
                <div className={`nav-item ${view === 'trash' ? 'active' : ''}`} onClick={() => setView('trash')}>
                    <Trash2 size={22} />
                    <span>Lixeira</span>
                </div>
            </nav>

            {/* Sidebar */}
            <aside className={`admin-sidebar ${expandedId === 'mobile-menu' ? 'open' : ''}`}>
                <div className="admin-brand">
                    <span className="admin-brand-mark">G</span>
                    <div className="admin-brand-copy"><strong>GRAPHÈNE</strong><span>PAINEL OPERACIONAL</span></div>
                    <Button variant="glass" className="lg-hidden" onClick={() => setExpandedId(null)} style={{ padding: '5px' }}>
                        <X size={20} />
                    </Button>
                </div>
                <nav className="admin-nav">
                    <span className="admin-nav-label">ATENDIMENTO</span>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'active' ? 'active' : ''}`}
                        onClick={() => { setView('active'); setExpandedId(null); }}
                    >
                        <MessageCircle size={18} /> Solicitações
                    </Button>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'orders' ? 'active' : ''}`}
                        onClick={() => { setView('orders'); setExpandedId(null); }}
                    >
                        <PackageCheck size={18} /> Pedidos e Entregas
                        {paidSummary.count > 0 && <b className="admin-nav-badge" aria-label={`${paidSummary.count} pagos aguardando preparo`}>{paidSummary.count}</b>}
                    </Button>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'finance' ? 'active' : ''}`}
                        onClick={() => { setView('finance'); setExpandedId(null); }}
                    >
                        <WalletCards size={18} /> Financeiro
                    </Button>
                    <Button variant="ghost" className={`admin-nav-link ${view === 'customers' ? 'active' : ''}`} onClick={() => { setView('customers'); setExpandedId(null); }}>
                        <UserRound size={18} /> Clientes
                    </Button>
                    <span className="admin-nav-label">GESTÃO</span>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'counter' ? 'active' : ''}`}
                        onClick={() => { setView('counter'); setExpandedId(null); }}
                    >
                        <Monitor size={18} /> Acessos da Equipe
                    </Button>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'products' ? 'active' : ''}`}
                        onClick={() => { setView('products'); setExpandedId(null); }}
                    >
                        <Package size={18} /> Produtos
                    </Button>
                    <Button variant="ghost" className={`admin-nav-link ${view === 'materials' ? 'active' : ''}`} onClick={() => { setView('materials'); setExpandedId(null); }}>
                        <FlaskConical size={18} /> Matérias-primas
                    </Button>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'shipping' ? 'active' : ''}`}
                        onClick={() => { setView('shipping'); setExpandedId(null); }}
                    >
                        <Truck size={18} /> Frete e entrega
                    </Button>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'admins' ? 'active' : ''}`}
                        onClick={() => { setView('admins'); setExpandedId(null); }}
                    >
                        <Shield size={18} /> Admins
                    </Button>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'partners' ? 'active' : ''}`}
                        onClick={() => { setView('partners'); setExpandedId(null); }}
                    >
                        <Users size={18} /> Parceiros
                    </Button>
                    <Button variant="ghost" className={`admin-nav-link ${view === 'partnerResults' ? 'active' : ''}`} onClick={() => { setView('partnerResults'); setExpandedId(null); }}>
                        <Scale size={18} /> Resultado das parcerias
                    </Button>
                    <span className="admin-nav-label">SISTEMA</span>
                    <Button
                        variant="ghost"
                        className={`admin-nav-link ${view === 'trash' ? 'active' : ''}`}
                        onClick={() => { setView('trash'); setExpandedId(null); }}
                    >
                        <Trash2 size={18} /> Lixeira
                    </Button>
                </nav>
                <div className="admin-sidebar-footer"><Button variant="ghost" className="admin-logout" onClick={handleLogout}><LogOut size={18} /> Encerrar sessão</Button></div>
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
                        {view === 'trash' && (
                            <Button variant="glass" onClick={() => setView('active')} style={{ padding: '10px', borderRadius: '50%' }}>
                                <ArrowLeft size={24} />
                            </Button>
                        )}
                        <span className="admin-eyebrow">CENTRAL DE OPERAÇÕES</span>
                        <h1 className="admin-page-title">
                            {view === 'active' ? 'Solicitações' : view === 'orders' ? 'Pedidos e Entregas' : view === 'counter' ? 'Acessos da Equipe' : view === 'finance' ? 'Central Financeira' : view === 'products' ? 'Gerenciar Produtos' : view === 'materials' ? 'Gerenciar Matérias-primas' : view === 'shipping' ? 'Frete e entrega' : view === 'admins' ? 'Gerenciar Admins' : view === 'partners' ? 'Parceiros' : view === 'partnerResults' ? 'Resultado das parcerias' : view === 'customers' ? 'Clientes e pós-venda' : 'Lixeira'}
                        </h1>
                        <p className="admin-page-copy">{view === 'orders' ? 'Acompanhe pagamentos, separação e envios em um só lugar.' : view === 'finance' ? 'Controle vendas, taxas, comissões, cupons e repasses em uma única área.' : view === 'partners' ? 'Analise inscrições, ative cupons e acompanhe o acesso dos parceiros.' : view === 'partnerResults' ? 'Veja quanto cada parceira vendeu, quanto recebeu e se está dando lucro ou prejuízo.' : view === 'customers' ? 'Veja quem compra com frequência, quem está sumindo e com quem falar hoje.' : view === 'active' ? 'Receitas e solicitações recebidas pelos canais da Graphène.' : 'Gerencie os dados operacionais da Graphène com segurança.'}</p>
                    </div>
                    <div className="admin-header-actions">
                        <span className="admin-role">ACESSO ADMINISTRATIVO</span>
                        <Button variant="outline" className="admin-site-link" onClick={() => window.location.href = '/'}>
                            🌐 Ver Site
                        </Button>
                    </div>
                    <nav className="admin-preview-links" aria-label="Visualização das áreas do site">
                        <span>Visualizar áreas</span>
                        <Link to="/?adminPreview=1"><Eye size={14}/> Loja</Link>
                        <Link to="/minha-conta?adminPreview=1"><UserRound size={14}/> Cliente</Link>
                        <Link to="/parceiros/painel"><Users size={14}/> Parceiro</Link>
                        <Link to="/checkout?adminPreview=1"><ShoppingBag size={14}/> Checkout</Link>
                        <Link to="/balcaographene"><Monitor size={14}/> Balcão</Link>
                        <Link to="/farmaceutico"><FlaskConical size={14}/> Farmacêutico</Link>
                        <Link to="/colaboradores"><LayoutGrid size={14}/> Equipe</Link>
                    </nav>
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
                        <Card>
                            <div className="admin-section-heading"><strong>Novo administrador</strong><span>Entra com o e-mail, em todas as áreas do site</span></div>
                            <form className="admin-admin-form" onSubmit={handleAddAdmin}>
                                <div className="admin-admin-field">
                                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>E-mail</label>
                                    <input type="email" autoComplete="off" required value={newAdminEmail} onChange={e => setNewAdminEmail(e.target.value)} placeholder="pessoa@exemplo.com" style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'white', outline: 'none' }} />
                                </div>
                                <div className="admin-admin-field">
                                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Senha inicial (obrigatória se a pessoa não tiver conta ou já usar senha; contas só com Google não precisam)</label>
                                    <PasswordField autoComplete="new-password" minLength={10} maxLength={128} value={newAdminPass} onChange={e => setNewAdminPass(e.target.value)} placeholder="Mínimo de 10 caracteres" style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'white', outline: 'none' }} />
                                </div>
                                <Button type="submit" variant="primary" className="admin-admin-submit" style={{ justifyContent: 'center' }}>Adicionar administrador</Button>
                            </form>
                            <p style={{ marginTop: '0.9rem', fontSize: '0.82rem', opacity: 0.75, lineHeight: 1.5 }}>Quem já tem conta no site continua com a própria senha ou com o Google. Se você preencher a senha para uma conta que já existe, ela passa a ser a nova senha dessa conta. Cada um troca a própria senha em <Link to="/minha-conta" style={{ color: 'var(--primary-blue)' }}>Minha conta</Link>.</p>
                        </Card>

                        <Card>
                            <div className="admin-section-heading"><strong>Administradores</strong><span>{admins.filter(admin => admin.email).length} com acesso por e-mail</span></div>
                            <ul style={{ listStyle: 'none' }}>
                                {admins.map(admin => (
                                    <li key={admin.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', alignItems: 'center', gap: '1rem' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', minWidth: 0 }}>
                                            <Shield size={20} color="var(--primary-blue)" style={{ flexShrink: 0 }} />
                                            <span style={{ overflowWrap: 'anywhere' }}>{admin.email || <>{admin.username} <small style={{ opacity: 0.65 }}>· login antigo sem e-mail, não entra mais</small></>}{admin.email && admin.email === adminEmail && <small style={{ opacity: 0.65 }}> · você</small>}</span>
                                        </div>
                                        {admin.email !== adminEmail && <Button variant="outline" onClick={() => handleDeleteAdmin(admin.id)} style={{ borderColor: '#FF4D4D', color: '#FF4D4D', padding: '5px 10px', fontSize: '0.8rem' }}>Remover</Button>}
                                    </li>
                                ))}
                            </ul>
                        </Card>

                        <Card>
                            <div className="admin-section-heading"><strong>Registro de ações</strong><span>Últimas 100 ações sensíveis</span></div>
                            {auditEntries.length === 0 ? <p style={{ padding: '1rem', opacity: 0.7 }}>Nenhuma ação registrada ainda.</p> : (
                                <ul style={{ listStyle: 'none' }}>
                                    {auditEntries.map(entry => (
                                        <li key={entry.id} style={{ padding: '0.75rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: '0.86rem', overflowWrap: 'anywhere' }}>
                                            <strong>{auditLabels[entry.action] || entry.action}</strong>
                                            {entry.target && <span style={{ opacity: 0.75 }}> · {entry.target}</span>}
                                            {entry.details?.passwordSet && <span style={{ color: '#f5c04e' }}> · senha definida</span>}
                                            <div style={{ opacity: 0.6, fontSize: '0.78rem', marginTop: '2px' }}>{entry.actor} · {new Date(entry.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>
                    </div>
                ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '2rem' }}>
                        {/* List */}
                        <Card>
                            <div className="admin-section-heading"><strong>{view === 'active' ? 'Solicitações recebidas' : 'Itens na lixeira'}</strong><span>{requests.length} {requests.length === 1 ? 'registro' : 'registros'}</span></div>
                            {soonRequests.length > 0 && (
                                <div className="admin-request-soon">
                                    <span><strong>{soonRequests.length} {soonRequests.length === 1 ? 'orçamento será apagado' : 'orçamentos serão apagados'} nos próximos 30 dias.</strong> Marque “Virou pedido” nos que viraram venda, para guardar a receita.</span>
                                    <button type="button" onClick={() => setOnlySoon(value => !value)}>{onlySoon ? 'Ver todos' : 'Ver só esses'}</button>
                                </div>
                            )}
                            <ul className="admin-request-list" style={{ listStyle: 'none' }}>
                                {requests.length === 0 ? (
                                    <p style={{ padding: '1rem', opacity: 0.7 }}>
                                        {view === 'active' ? 'Nenhuma solicitação encontrada.' : 'Lixeira vazia.'}
                                    </p>
                                ) : (
                                    shownRequests.map(req => (
                                    <li key={req.id} className="admin-request-row" style={{ display: 'flex', flexDirection: 'column' }}>
                                            <div className="request-item-header" style={{ display: 'flex', justifyContent: 'space-between', padding: '1rem', alignItems: 'center', gap: '1rem' }}>
                                                <div style={{ flex: 1 }}>
                                                    <strong style={{ fontSize: '1.1rem', color: '#fff', display: 'block', marginBottom: '4px' }}>{req.nome_cliente}</strong>
                                                    <div style={{ opacity: 0.5, fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                        <FileText size={14} />
                                                        {new Date(req.created_at).toLocaleString()}
                                                    </div>
                                                </div>

                                                <div className="request-item-actions" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                                    {view === 'active' ? (
                                                        // Active View Actions
                                                        <>
                                                            <a href={whatsappLink(req.whatsapp) || undefined} target="_blank" rel="noopener noreferrer" style={{ flex: 1 }} title={whatsappLink(req.whatsapp) ? `WhatsApp ${req.whatsapp}` : `Número inválido: ${req.whatsapp || 'não informado'}`} onClick={e => { if (!whatsappLink(req.whatsapp)) { e.preventDefault(); toast.error(`Número de WhatsApp inválido: ${req.whatsapp || 'não informado'}`); } }}>
                                                                <Button variant="outline" style={{ borderColor: '#25D366', color: '#25D366', width: '100%', justifyContent: 'center', padding: '8px 12px' }}>
                                                                    <MessageCircle size={18} /> <span className="lg-visible">WhatsApp</span>
                                                                </Button>
                                                            </a>

                                                            <Button
                                                                variant="glass"
                                                                onClick={() => updateStatus(req.id, 'trash')}
                                                                title="Mover para Lixeira"
                                                                style={{ padding: '8px', color: '#94a3b8', border: '1px solid rgba(148, 163, 184, 0.1)', background: 'transparent' }}
                                                            >
                                                                <Trash2 size={20} />
                                                            </Button>
                                                        </>
                                                    ) : (
                                                        // Trash View Actions
                                                        <>
                                                            <Button variant="outline" onClick={() => updateStatus(req.id, 'active')} style={{ borderColor: '#00E5FF', color: '#00E5FF' }}>
                                                                <RotateCcw size={18} /> Restaurar
                                                            </Button>

                                                            <Button variant="outline" onClick={() => deleteForever(req.id)} style={{ borderColor: '#FF4D4D', color: '#FF4D4D' }}>
                                                                <X size={18} /> Excluir
                                                            </Button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>

                                            {hasRetention(req) && (
                                                <div className="admin-request-retention">
                                                    <span className={becameOrder(req) ? 'is-order' : deletesSoon(req) ? 'is-soon' : ''}>{retentionText(req)}</span>
                                                    <button type="button" onClick={() => markOrder(req, !becameOrder(req))}>{becameOrder(req) ? 'Desmarcar' : <><PackageCheck size={15} aria-hidden="true" /> Virou pedido</>}</button>
                                                </div>
                                            )}

                                            {hasAttachments(req.arquivo_url) && (
                                                <div style={{ padding: '0 1rem 1rem' }}>
                                                    <PrescriptionFiles
                                                        clientName={req.nome_cliente}
                                                        loadFiles={async () => (await invokeAdmin({ action: 'get_request_files', requestId: req.id })).files || []}
                                                    />
                                                </div>
                                            )}
                                        </li>
                                    ))
                                )}
                            </ul>
                        </Card>
                    </div>
                )}

                </div>
            </main>
        </div >
    );
};

export default Admin;
