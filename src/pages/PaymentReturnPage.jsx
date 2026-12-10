import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock3, CreditCard, LoaderCircle, MapPin, MessageCircle, PackageCheck, Truck, XCircle } from 'lucide-react';
import { Toaster } from 'sonner';
import StoreLayout from '../components/StoreLayout';
import { useStore } from '../context/StoreContext';
import { supabase } from '../lib/supabaseClient';
import { orderPaymentStatus } from '../lib/checkoutApi';
import { money } from '../utils/commerce';
import { payHereFrom } from '../utils/paymentViews';
import { formatOrderAddress, formatOrderDateTime, orderNextSteps, orderNumber, orderVariantText, orderWhatsAppUrl, paymentMethodLabel, shippingPriceLabel } from '../utils/orderConfirmation';
import '../styles/purchase.css';
import '../styles/payment.css';

// Pagamento no próprio site (Pix ou cartão), carregado só quando o pedido ainda pode ser pago.
const OrderPayment = lazy(() => import('../components/payment/OrderPayment'));
const orderIdPattern = /^[0-9a-f-]{36}$/i;
const statusText = {
    awaiting_payment: 'Aguardando pagamento',
    paid: 'Pagamento confirmado',
    processing: 'Em preparação no laboratório',
    shipped: 'Enviado',
    delivered: 'Entregue',
    cancelled: 'Cancelado',
};

export default function PaymentReturnPage() {
    const { customer } = useStore();
    return <CustomerPaymentReturn key={customer?.id || 'guest'} />;
}

function CustomerPaymentReturn() {
    const [params] = useSearchParams();
    const { customer, authReady, settleCart } = useStore();
    const [order, setOrder] = useState(null);
    const [unavailable, setUnavailable] = useState(false);
    const [checked, setChecked] = useState(false);
    const [payStatus, setPayStatus] = useState(null);
    const [version, setVersion] = useState(0);
    // Volta do Checkout Pro (?status=...): mantém a consulta de 60 s antes de oferecer o pagamento aqui.
    const fromProvider = params.has('status') || params.has('collection_status');
    let orderId = params.get('pedido') || params.get('external_reference');
    try { orderId ||= sessionStorage.getItem('graphene_payment_order'); } catch { /* Storage is optional. */ }
    useEffect(() => {
        if (!customer || !orderId || !orderIdPattern.test(orderId)) return;
        let active = true;
        let timer;
        let attempts = 0;
        const limit = fromProvider || version > 0 ? 12 : 1;
        const check = async () => {
            let data = null;
            let error = null;
            try {
                ({ data, error } = await supabase.from('orders')
                    .select('id,checkout_key,subtotal,discount_amount,discount_code,shipping_amount,total,status,payment_status,payment_method,payment_details,paid_at,created_at,shipping_address,carrier,tracking_code,order_items(product_id,product_name,unit_price,quantity,variant)')
                    .eq('id', orderId).maybeSingle());
            } catch (failure) {
                error = failure;
            }
            if (!active) return;
            setUnavailable(Boolean(error || !data));
            if (data) {
                setOrder(data);
                if (data.payment_status === 'paid') {
                    settleCart(data.id, data.order_items || []);
                    try {
                        const key = `graphene_checkout_attempt:${customer.id}`;
                        const attempt = JSON.parse(sessionStorage.getItem(key) || 'null');
                        if (attempt?.key === data.checkout_key) sessionStorage.removeItem(key);
                    } catch { /* Optional storage must not affect confirmation. */ }
                }
            }
            if ((!data || data.payment_status === 'pending') && ++attempts < limit) timer = setTimeout(check, 5000);
            else setChecked(true);
        };
        check();
        return () => { active = false; clearTimeout(timer); };
    }, [customer, orderId, settleCart, fromProvider, version]);

    const paid = order?.payment_status === 'paid';
    const refunded = order?.payment_status === 'refunded';
    const failed = order?.payment_status === 'failed';
    const awaiting = checked && Boolean(customer) && (order?.payment_status === 'pending' || failed) && order?.status === 'awaiting_payment';
    const awaitingOrder = awaiting ? order.id : null;
    // Pedido ainda sem pagamento: pergunta ao servidor se dá para pagar aqui (payHereFrom: pagamento no site, Pix aberto,
    // cartão em análise ou tentativa em processamento). No modo de redirecionamento (ou sem resposta), a tela continua a
    // mesma de antes, que já orienta a conferir em Minha conta. Exceção à regra do aviso (toast) em toda chamada:
    // consulta opcional, sem aviso para não mostrar erro a quem paga pelo Checkout Pro.
    useEffect(() => {
        if (!awaitingOrder || !customer) return undefined;
        let active = true;
        orderPaymentStatus(awaitingOrder, { expectedUserId: customer.id })
            .then(status => { if (active) setPayStatus(payHereFrom(status) ? { orderId: awaitingOrder, status } : null); })
            .catch(() => { if (active) setPayStatus(null); });
        return () => { active = false; };
    }, [awaitingOrder, customer]);
    const payable = awaiting && payStatus?.orderId === order.id;

    if (!authReady) {
        return <StoreLayout><section className="purchase-page"><div className="purchase-container">
            <div className="purchase-card purchase-return" role="status"><LoaderCircle className="spin" size={34} aria-hidden="true" /><p>Carregando seu pedido…</p></div>
        </div></section></StoreLayout>;
    }

    if (!customer) {
        const returnTo = orderId && orderIdPattern.test(orderId) ? `/pedido/retorno?pedido=${orderId}` : '/minha-conta';
        return <StoreLayout><section className="purchase-page"><div className="purchase-container">
            <div className="purchase-card purchase-return" role="status">
                <PackageCheck size={42} aria-hidden="true" />
                <span className="purchase-eyebrow">Sua compra na Graphène</span>
                <h1>Entre para ver seu pedido</h1>
                <p>Por segurança, os detalhes do pedido aparecem somente na conta usada na compra.</p>
                <Link className="purchase-primary" to="/entrar" state={{ returnTo }}>Entrar na minha conta</Link>
                <Link className="purchase-continue" to="/produtos">Voltar à loja</Link>
            </div>
        </div></section></StoreLayout>;
    }

    if (payable) return <StoreLayout><section className="purchase-page"><Toaster position="top-center" richColors /><div className="purchase-container">
        <div className="purchase-card purchase-return is-paying"><span className="purchase-eyebrow">Sua compra na Graphène</span>
            <h1>Pagamento do pedido</h1>
            <div className="purchase-amount purchase-total"><span>Pedido #{orderNumber(order.id)}</span><strong>{money(order.total)}</strong></div>
            <Suspense fallback={<div className="pay-loading" role="status"><LoaderCircle size={18} /> Carregando o pagamento…</div>}>
                <OrderPayment orderId={order.id} amount={Number(order.total)} initialStatus={payStatus.status} customerId={customer.id} payerEmail={customer.email} mode="return"
                    onPaid={() => setVersion(current => current + 1)} onUnavailable={() => setPayStatus(null)} />
            </Suspense>
            <Link className="purchase-continue" to="/minha-conta">Ver meus pedidos</Link>
        </div>
    </div></section></StoreLayout>;

    if (paid && order) {
        const items = Array.isArray(order.order_items) ? order.order_items : [];
        const address = formatOrderAddress(order.shipping_address);
        const paidAtText = formatOrderDateTime(order.paid_at || order.created_at);
        const steps = orderNextSteps(order);
        const code = orderNumber(order.id);
        return <StoreLayout><section className="purchase-page"><div className="purchase-container">
            <div className="purchase-card purchase-return is-confirmed" role="status">
                <header className="return-hero">
                    <span className="return-badge"><CheckCircle2 size={28} aria-hidden="true" /></span>
                    <div>
                        <span className="purchase-eyebrow">Pedido #{code}</span>
                        <h1>Pagamento confirmado</h1>
                        <p>Recebemos o pagamento do seu pedido. Confira abaixo o resumo completo da compra e os próximos passos.</p>
                    </div>
                </header>

                <div className="return-meta">
                    <div><span>Situação</span><strong>{statusText[order.status] || 'Pagamento confirmado'}</strong></div>
                    <div><span>Meio de pagamento</span><strong>{paymentMethodLabel(order)}</strong></div>
                    {paidAtText && <div><span>Confirmado em</span><strong>{paidAtText}</strong></div>}
                    <div><span>Total pago</span><strong>{money(order.total)}</strong></div>
                </div>

                {items.length > 0 && <section className="return-block" aria-labelledby="return-items-title">
                    <h2 id="return-items-title"><PackageCheck size={18} aria-hidden="true" /> Produtos do pedido</h2>
                    <div className="purchase-mini-items">
                        {items.map((item, index) => {
                            const variant = orderVariantText(item.variant);
                            return <div className="purchase-mini-item" key={`${item.product_id || 'item'}-${index}`}>
                                <span>
                                    <strong>{item.product_name || 'Produto'}</strong>
                                    {variant && <small>{variant}</small>}
                                    <small>{item.quantity} × {money(item.unit_price)}</small>
                                </span>
                                <b>{money(Number(item.quantity || 1) * Number(item.unit_price || 0))}</b>
                            </div>;
                        })}
                    </div>
                    <div className="purchase-amount"><span>Produtos</span><strong>{money(order.subtotal ?? order.total)}</strong></div>
                    <div className="purchase-amount"><span>Entrega</span><strong>{shippingPriceLabel(order)}</strong></div>
                    {Number(order.discount_amount) > 0 && <div className="purchase-amount purchase-discount">
                        <span>Cupom {order.discount_code || ''}</span><strong>− {money(order.discount_amount)}</strong>
                    </div>}
                    <div className="purchase-amount purchase-total return-total"><span>Total pago</span><strong>{money(order.total)}</strong></div>
                </section>}

                <div className="return-grid">
                    {address && <section className="return-block" aria-labelledby="return-delivery-title">
                        <h2 id="return-delivery-title"><MapPin size={18} aria-hidden="true" /> Entrega</h2>
                        <address className="purchase-address">
                            {address.name && <strong>{address.name}</strong>}
                            {address.line1 && <span>{address.line1}</span>}
                            {address.line2 && <span>{address.line2}</span>}
                            {address.contact && <span>{address.contact}</span>}
                        </address>
                        {address.delivery && <div className="purchase-delivery">
                            <Truck size={18} aria-hidden="true" />
                            <div>
                                <strong>{address.delivery.title}</strong>
                                <span>{address.delivery.detail}</span>
                                {address.pickupAddress && <span>Retirada na loja: {address.pickupAddress}.</span>}
                            </div>
                        </div>}
                        {order.tracking_code && <p className="return-tracking"><strong>Rastreio{order.carrier ? ` (${order.carrier})` : ''}:</strong> {order.tracking_code}</p>}
                    </section>}

                    <section className="return-block" aria-labelledby="return-next-title">
                        <h2 id="return-next-title"><CreditCard size={18} aria-hidden="true" /> O que acontece agora</h2>
                        <ol className="purchase-next return-steps">
                            {steps.map((step, index) => <li key={index}>{step}</li>)}
                        </ol>
                    </section>
                </div>

                <div className="return-actions">
                    <Link className="purchase-primary" to="/minha-conta">Acompanhar em Minha conta</Link>
                    <a className="purchase-secondary" href={orderWhatsAppUrl(order, { paid: true })} target="_blank" rel="noreferrer">
                        <MessageCircle size={17} aria-hidden="true" /> Falar com a farmácia no WhatsApp
                    </a>
                </div>
                {order.status !== 'cancelled' && <p className="return-cancel-note">Mudou de ideia? Você pode <Link to={`/minha-conta?cancelar=${order.id}`}>pedir o cancelamento em Minha conta</Link>. Antes de a farmácia começar o preparo, o reembolso é na hora.</p>}
                <Link className="purchase-continue" to="/produtos">Continuar comprando</Link>
            </div>
        </div></section></StoreLayout>;
    }

    const Icon = paid ? CheckCircle2 : failed || refunded ? XCircle : Clock3;
    return <StoreLayout><section className="purchase-page"><div className="purchase-container">
        <div className="purchase-card purchase-return" role="status"><Icon size={42} aria-hidden="true" /><span className="purchase-eyebrow">Sua compra na Graphène</span>
            <h1>{paid ? 'Pagamento confirmado' : refunded ? 'Pagamento estornado' : failed ? 'Pagamento não concluído' : 'Acompanhe seu pagamento'}</h1>
            <p>{paid ? 'Seu pedido foi recebido. Acompanhe a preparação e a entrega na sua conta.' : refunded ? 'O valor deste pedido foi estornado pelo mesmo meio de pagamento. Consulte os detalhes na sua conta.' : failed ? 'Confira o pedido na sua conta antes de tentar novamente. Os produtos continuam no carrinho.' : unavailable ? 'Não conseguimos consultar o pedido agora. Verifique o status na sua conta antes de fazer outro pagamento.' : 'A confirmação pode levar alguns instantes. Consulte seus pedidos antes de realizar um novo pagamento.'}</p>
            {order && <div className="purchase-amount purchase-total"><span>Pedido #{orderNumber(order.id)}</span><strong>{money(order.total)}</strong></div>}
            <div className="return-actions is-compact">
                <Link className="purchase-primary" to="/minha-conta">Acompanhar meus pedidos</Link>
                {order && <a className="purchase-secondary" href={orderWhatsAppUrl(order, { paid: false })} target="_blank" rel="noreferrer"><MessageCircle size={17} aria-hidden="true" /> Falar no WhatsApp</a>}
            </div>
            <Link className="purchase-continue" to={failed ? '/carrinho' : '/produtos'}>{failed ? 'Voltar ao carrinho' : 'Continuar comprando'}</Link>
        </div>
    </div></section></StoreLayout>;
}
