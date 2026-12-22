import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Copy, LoaderCircle, MessageCircle, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { Toaster, toast } from 'sonner';
import PartnerGoalCard from '../components/PartnerGoalCard';
import PartnerLinks from '../components/PartnerLinks';
import StaffButton from '../components/staff/StaffButton';
import StaffFonts from '../components/staff/StaffFonts';
import '../styles/partner-portal.css';

const DIRECTOR_WHATSAPP_PHONE = '5522998994412';
const DIRECTOR_WHATSAPP_DISPLAY = '(22) 99899-4412';

const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = value => value ? new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'medium' }) : '—';

const partnerStatusLabel = status => ({ approved: 'aprovado', pending: 'em análise', rejected: 'não aprovado', suspended: 'suspenso' }[status] || status);
const commissionStates = {
  pending: { label: 'Em prazo', tone: 'is-warn' },
  available: { label: 'Liberada', tone: 'is-ok' },
  paid: { label: 'Paga', tone: 'is-info' },
  cancelled: { label: 'Cancelada', tone: 'is-bad' },
};

const PartnerPortal = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // Administradores escolhem um parceiro (?parceiro=id) e veem o painel dele, só para leitura.
  const selectedPartner = new URLSearchParams(location.search).get('parceiro') || '';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const adminView = Boolean(data?.adminView || data?.state === 'admin');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    // Login único: a conta do site é a mesma da loja; não sai dela aqui.
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    const accessToken = refreshed.session?.access_token;
    if (refreshError || !accessToken) {
      navigate('/parceiros/entrar');
      return;
    }
    const { data: response, error } = await supabase.functions.invoke('partner-portal', {
      body: { action: 'dashboard', ...(selectedPartner ? { partnerId: selectedPartner } : {}) },
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (response?.state === 'not_partner') {
      navigate('/parceiros/entrar?reason=not_partner');
      return;
    }
    if (error || response?.error) {
      if (response?.error === 'unauthorized') {
        navigate('/parceiros/entrar');
        return;
      }
      setLoadError('Não foi possível carregar os dados da sua conta agora. Tente novamente em instantes.');
    } else {
      setData(response);
    }
    setLoading(false);
  }, [navigate, selectedPartner]);

  const choosePartner = id => navigate(id ? `/parceiros/painel?parceiro=${encodeURIComponent(id)}` : '/parceiros/painel');
  const adminBar = adminView && (
    <div className="portal-admin-bar">
      <span>Visão do administrador, só para leitura</span>
      <select aria-label="Escolher parceiro" value={selectedPartner} onChange={event => choosePartner(event.target.value)}>
        <option value="">Escolher parceiro…</option>
        {(data?.partners || []).map(partner => <option key={partner.id} value={partner.id}>{partner.full_name} · {partner.referral_code || partnerStatusLabel(partner.status)}</option>)}
      </select>
    </div>
  );

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const metrics = useMemo(() => data?.metrics || {
    paidSalesCount: 0,
    paidSalesAmount: 0,
    pendingCommission: 0,
    availableCommission: 0,
    paidCommission: 0
  }, [data]);

  const productCredits = useMemo(() => data?.productCredits || {
    granted: 0,
    used: 0,
    balance: 0,
    movements: []
  }, [data]);

  const copyCoupon = async () => {
    if (!data?.coupon?.code) return;
    await navigator.clipboard.writeText(data.coupon.code);
    toast.success('Cupom copiado com sucesso!');
  };

  const signOut = async () => {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    navigate('/parceiros/entrar');
  };

  const getDirectWaUrl = (messageText) => {
    const msg = encodeURIComponent(messageText);
    return `https://wa.me/${DIRECTOR_WHATSAPP_PHONE}?text=${msg}`;
  };

  // Voltar ao site mantém a conta conectada; só "Sair" encerra a sessão.
  const partnerExits = <><Link to="/">Voltar ao site</Link><button type="button" onClick={signOut}>Sair</button></>;

  // Todas as telas usam a mesma moldura, com as duas saídas no topo.
  const shell = content => (
    <div className="gx portal">
      <StaffFonts />
      <Toaster richColors />
      {adminBar}
      <header className="portal-top">
        <Link className="portal-brand" to="/"><strong>Graphène</strong><span>Parceiros</span></Link>
        <nav aria-label="Conta">
          {adminView
            ? <button type="button" onClick={() => navigate('/admin')}>Voltar ao painel</button>
            : partnerExits}
        </nav>
      </header>
      {content}
    </div>
  );

  if (loading) return shell(<p className="gx-loading portal-loading" role="status"><LoaderCircle className="spin" size={20} aria-hidden="true" /> Carregando seu painel…</p>);

  const profile = data?.profile;

  if (!loadError && data?.state === 'admin') {
    const partners = data.partners || [];
    return shell(
      <main className="portal-status">
        <h1>Escolha um parceiro</h1>
        <p>Você verá o painel como a pessoa vê.</p>
        {partners.length ? <ul className="portal-picker">{partners.map(partner => <li key={partner.id}>
          <button type="button" onClick={() => choosePartner(partner.id)}><strong>{partner.full_name}</strong><small>{partner.referral_code || 'sem cupom'} · {partnerStatusLabel(partner.status)}</small></button>
        </li>)}</ul> : <p>Nenhum parceiro cadastrado ainda.</p>}
      </main>
    );
  }

  if (loadError || !profile) return shell(
    <main className="portal-status">
      <h1>Não foi possível abrir o seu painel</h1>
      <p>{loadError || 'Sua conta de parceiro ainda não foi localizada.'}</p>
      <StaffButton type="button" variant="outline" size="lg" onClick={load}>Tentar novamente</StaffButton>
    </main>
  );

  // Cadastro ainda não aprovado
  if (profile.status !== 'approved') {
    const isPending = profile.status === 'pending';
    const isRejected = profile.status === 'rejected';
    const isSuspended = profile.status === 'suspended';

    const waText = isPending
      ? `Olá! Sou ${profile.full_name}, fiz meu cadastro de parceiro(a) na Graphène e gostaria de falar diretamente com a diretoria sobre a aprovação.`
      : `Olá! Sou ${profile.full_name}, parceiro(a) cadastrado na Graphène e gostaria de falar com a diretoria sobre meu acesso ao painel.`;

    return shell(
      <main className="portal-status">
        <span className={`gx-tag ${isPending ? 'is-warn' : 'is-bad'}`}>{isRejected ? 'Não aprovado' : isSuspended ? 'Suspenso' : 'Em análise'}</span>
        <h1>{isRejected ? 'Sua solicitação precisa de revisão' : isSuspended ? 'Seu acesso está suspenso por enquanto' : 'Seu cadastro está em análise'}</h1>
        <p>
          {isRejected
            ? (profile.rejection_reason || 'Fale com a nossa diretoria para saber mais.')
            : isSuspended
              ? 'Fale com a nossa diretoria para regularizar o seu acesso ao programa.'
              : 'A diretoria analisa cada perfil. Para agilizar ou tirar dúvidas sobre comissão e cupom, fale com a gente pelo WhatsApp.'}
        </p>
        <a className="gx-btn gx-btn-primary gx-btn-lg" href={getDirectWaUrl(waText)} target="_blank" rel="noreferrer"><MessageCircle size={18} aria-hidden="true" /> WhatsApp da diretoria</a>
        <small>{DIRECTOR_WHATSAPP_DISPLAY} · solicitação enviada em {date(profile.created_at)}</small>
      </main>
    );
  }

  // Parceiro aprovado
  const directWaMessage = `Olá! Sou ${profile.full_name}, parceiro(a) oficial da Graphène. Gostaria de falar sobre produtos na loja física / parceria.`;

  return shell(
    <main className="portal-main">
      <header className="portal-intro">
        <div>
          <h1>Olá, {profile.full_name.split(' ')[0]}</h1>
          <p>Suas vendas pelo cupom, suas comissões e o seu vale em produtos.</p>
        </div>
        <StaffButton type="button" variant="outline" onClick={load}><RefreshCw size={16} aria-hidden="true" /> Atualizar</StaffButton>
      </header>

      <section className="portal-coupon" aria-label="Seu cupom">
        <div>
          <span>Seu cupom</span>
          <strong>{data.coupon?.code || profile.referral_code}</strong>
        </div>
        <p>{data.coupon?.discount_type === 'percentage' ? `Dá ${data.coupon.discount_value}% de desconto para quem compra com ele no site.` : 'Exclusivo para as suas indicações.'}</p>
        <StaffButton type="button" variant="primary" size="lg" onClick={copyCoupon}><Copy size={17} aria-hidden="true" /> Copiar cupom</StaffButton>
      </section>

      <PartnerGoalCard goal={data.goal} />

      <section className="portal-section">
        <header className="portal-head">
          <h2>Comissões em dinheiro</h2>
          <p>Geradas pelos pedidos pagos com o seu cupom no site e repassadas por Pix.</p>
        </header>
        <div className="gx-metrics">
          <article><strong className="gx-ok">{money(metrics.availableCommission)}</strong><span>Disponível para Pix</span></article>
          <article><strong>{money(metrics.pendingCommission)}</strong><span>Em prazo de segurança</span></article>
          <article><strong>{metrics.paidSalesCount}</strong><span>Vendas confirmadas</span></article>
          <article><strong>{money(metrics.paidSalesAmount)}</strong><span>Total vendido</span></article>
        </div>
      </section>

      {data.coupon?.code && <PartnerLinks code={data.coupon.code} partnerId={profile.id} adminView={adminView} avatarPath={profile.avatar_path} partnerName={profile.full_name} />}

      <section className="portal-section">
        <header className="portal-head">
          <h2>Vale em produtos</h2>
          <p>Para você retirar produtos na loja física. É separado das comissões em dinheiro.</p>
        </header>
        <div className="gx-metrics portal-credit">
          <article><strong className="gx-ok">{money(productCredits.balance)}</strong><span>Saldo disponível</span></article>
          <article><strong>{money(productCredits.granted)}</strong><span>Total recebido</span></article>
          <article><strong>{money(productCredits.used)}</strong><span>Já retirado</span></article>
        </div>
        {productCredits.movements?.length ? <ul className="portal-rows">
          {productCredits.movements.map(item => <li key={item.id}>
            <div>
              <strong>{item.description}</strong>
              <small>{new Date(item.spent_at || item.created_at).toLocaleDateString('pt-BR')} · {item.type === 'usage' ? 'retirado na loja' : 'vale recebido'}{item.invoice_ref ? ` · nota ${item.invoice_ref}` : ''}</small>
            </div>
            <span className={`gx-num ${item.type === 'usage' ? '' : 'gx-ok'}`}>{item.type === 'usage' ? '− ' : '+ '}{money(item.amount)}</span>
          </li>)}
        </ul> : <p className="portal-empty">Nenhuma retirada ainda. Quando você pegar produtos na loja, os lançamentos aparecem aqui.</p>}
      </section>

      <div className="portal-pair">
        <section className="portal-section">
          <header className="portal-head">
            <h2>Vendas pelo seu cupom</h2>
            <p>Só pedidos com pagamento aprovado geram comissão. O cupom foi usado {data.coupon?.redeemed_count || 0} {data.coupon?.redeemed_count === 1 ? 'vez' : 'vezes'}.</p>
          </header>
          {data.orders?.length ? <ul className="portal-rows">
            {data.orders.slice(0, 15).map(order => <li key={order.id}>
              <div><strong className="gx-mono">#{order.id.slice(-8).toUpperCase()}</strong><small>{date(order.created_at)}</small></div>
              <span className={`gx-tag ${order.payment_status === 'paid' ? 'is-ok' : 'is-warn'}`}>{order.payment_status === 'paid' ? 'Confirmado' : 'Pendente'}</span>
              <span className="gx-num">{money(order.total)}</span>
            </li>)}
          </ul> : <p className="portal-empty">As compras feitas com o seu cupom aparecem aqui assim que forem pagas.</p>}
        </section>

        <section className="portal-section">
          <header className="portal-head">
            <h2>Extrato de comissões</h2>
            <p>Já pago por Pix: {money(metrics.paidCommission)}.</p>
          </header>
          {data.commissions?.length ? <ul className="portal-rows">
            {data.commissions.slice(0, 15).map(item => {
              const state = commissionStates[item.status] || commissionStates.cancelled;
              return <li key={item.id}>
                <div><strong className="gx-mono">#{item.order_id.slice(-8).toUpperCase()}</strong><small>{item.status === 'pending' ? 'Libera em' : 'Liberação em'} {date(item.available_at)}</small></div>
                <span className={`gx-tag ${state.tone}`}>{state.label}</span>
                <span className="gx-num">{money(item.amount)}</span>
              </li>;
            })}
          </ul> : <p className="portal-empty">Nenhuma comissão gerada ainda.</p>}
        </section>
      </div>

      <section className="portal-contact">
        <div>
          <h2>Fale com a diretoria</h2>
          <p>Pedidos na loja física, notas fiscais e dúvidas da parceria.</p>
        </div>
        <a className="gx-btn gx-btn-outline gx-btn-lg" href={getDirectWaUrl(directWaMessage)} target="_blank" rel="noreferrer"><MessageCircle size={18} aria-hidden="true" /> {DIRECTOR_WHATSAPP_DISPLAY}</a>
      </section>
    </main>
  );
};

export default PartnerPortal;
