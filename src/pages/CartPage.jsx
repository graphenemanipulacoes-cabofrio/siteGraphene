import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, ArrowRight, ArrowLeft, LockKeyhole, MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import StoreLayout from '../components/StoreLayout';
import PurchaseSteps from '../components/PurchaseSteps';
import CouponPanel from '../components/CouponPanel';
import { useCoupon } from '../context/CouponContext';
import { FreeShippingProgress, ShippingEstimator } from '../components/ShippingEstimator';
import { useStore } from '../context/StoreContext';
import { money } from '../utils/commerce';
import { variantText } from '../utils/productOptions';
import { isOutOfStock, outOfStockReason } from '../utils/productAvailability';
import { WHATSAPP_URL, deliveryText, useShippingConfig, useShippingQuote } from '../utils/shipping';
import '../styles/purchase.css';

// Produtos que saíram do site depois de entrar no carrinho (o público só lê os ativos).
// Se a consulta falhar, nada é bloqueado aqui: o checkout confere de novo no servidor.
function useUnavailableProducts(cart) {
    const [status, setStatus] = useState({ unavailable: [], outOfStock: {} });
    const idsKey = [...new Set(cart.map(item => String(item.id)))].filter(id => /^\d+$/.test(id)).sort().join(',');
    useEffect(() => {
        if (!idsKey) return undefined;
        let active = true;
        const ids = idsKey.split(',');
        (async () => {
            try {
                const { data, error } = await supabase.from('produtos').select('id, name, options').in('id', ids);
                if (!active || error || !Array.isArray(data)) return;
                const available = new Set(data.map(row => String(row.id)));
                const outOfStock = {};
                for (const row of data) {
                    if (isOutOfStock(row)) outOfStock[String(row.id)] = outOfStockReason(row);
                }
                setStatus({
                    unavailable: ids.filter(id => !available.has(id) || Object.hasOwn(outOfStock, id)),
                    outOfStock,
                });
            } catch (error) {
                console.error('Erro ao conferir o carrinho:', error);
            }
        })();
        return () => { active = false; };
    }, [idsKey]);
    return status;
}

export default function CartPage() {
    const { cart, subtotal, itemCount, updateQuantity, removeItem, zip, cartReady, cartSyncing, cartSyncError, syncCart, customer } = useStore();
    const { coupon } = useCoupon();
    const { unavailable, outOfStock } = useUnavailableProducts(cart);
    const isUnavailable = item => unavailable.includes(String(item.id));
    const hasUnavailable = cart.some(isUnavailable);
    const config = useShippingConfig();
    const { quote } = useShippingQuote(zip, subtotal);
    const delivery = deliveryText(quote);
    const invalidPrice = cart.some(item => !(Number(item.price) > 0));
    const shipping = quote?.ok ? Number(quote.amount) || 0 : null;
    const total = subtotal - (coupon?.discountAmount || 0) + (shipping || 0);
    const canCheckout = cartReady && cart.length > 0 && !hasUnavailable && !invalidPrice;
    return <StoreLayout><section className="purchase-page cart-page"><div className="purchase-container">
        <Link to="/produtos" className="purchase-back"><ArrowLeft size={16} /> Continuar comprando</Link>
        <PurchaseSteps current={1} />
        <div className="purchase-heading"><div><h1>Meu carrinho</h1><p>{cart.length ? 'Confira os produtos e calcule o frete. Você revisa tudo antes de pagar.' : ''}</p></div>{cart.length > 0 && <span>{itemCount} {itemCount === 1 ? 'unidade' : 'unidades'}</span>}</div>
        {customer && cartReady && <p className={cartSyncError ? 'purchase-error' : 'purchase-hint'} role="status">{cartSyncError || (cartSyncing ? 'Salvando seu carrinho na conta…' : 'Carrinho salvo na sua conta. Você pode continuar em outro aparelho.')}{cartSyncError && <button className="purchase-text-link" disabled={cartSyncing} onClick={() => void syncCart()}>Tentar sincronizar</button>}</p>}
        {!cartReady ? <div className="purchase-empty" role="status">Carregando seu carrinho…</div> : !cart.length ? <div className="purchase-empty"><ShoppingBag size={36} /><h2>Seu carrinho está vazio</h2><p>Escolha seus produtos e adicione tudo o que precisar por aqui.</p><Link to="/produtos" className="purchase-primary">Ver produtos <ArrowRight size={18} /></Link></div> :
            <div className="purchase-layout"><div className="purchase-cart-main">
                <CouponPanel />
                <div className="purchase-card purchase-items">
                    {cart.map(item => <article className="purchase-item" key={item.key}>
                        <Link to={`/produto/${item.id}`} className="purchase-thumbnail"><img src={item.image_url || '/assets/logo.png'} alt="" /></Link>
                        <div className="purchase-item-body"><Link to={`/produto/${item.id}`}><h2>{item.name}</h2></Link>{variantText(item) && <p className="purchase-variant">{variantText(item)}</p>}<p>{Number(item.price) > 0 ? `${money(item.price)} cada` : 'Preço não informado'}</p>
                            <div className="purchase-item-controls"><div className="purchase-quantity"><button disabled={item.quantity <= 1} onClick={() => updateQuantity(item.key, item.quantity - 1)} aria-label={`Diminuir unidades de ${item.name}`}><Minus size={16} /></button><output aria-label={`Unidades de ${item.name}`}>{item.quantity}</output><button disabled={item.quantity >= 20} onClick={() => updateQuantity(item.key, item.quantity + 1)} aria-label={`Aumentar unidades de ${item.name}`}><Plus size={16} /></button></div><button className="purchase-remove" onClick={() => removeItem(item.key)} aria-label={`Remover ${item.name}`}><Trash2 size={16} /><span>Remover</span></button></div>
                            {item.quantity >= 20 && <small>Limite de 20 unidades por produto.</small>}
                            {isUnavailable(item) && <p className="purchase-error" role="status">{outOfStock[String(item.id)] ? `${outOfStock[String(item.id)]} Remova-o para continuar.` : 'Este produto não está mais disponível no site. Remova-o para continuar.'}</p>}
                        </div><strong className="purchase-item-total">{Number(item.price) > 0 ? money(item.price * item.quantity) : '—'}</strong>
                    </article>)}
                </div>
                <p className="purchase-help"><MessageCircle size={16} aria-hidden="true" /> Ficou com dúvida sobre algum produto? <a href={WHATSAPP_URL} target="_blank" rel="noreferrer">Fale com um farmacêutico</a>.</p>
            </div>
            <aside className="purchase-card purchase-summary"><h2>Resumo</h2>
                {!quote?.local && !quote?.regional && <FreeShippingProgress subtotal={subtotal} freeMin={config?.free_min} />}
                <div className="purchase-amount"><span>Produtos ({itemCount})</span><strong>{money(subtotal)}</strong></div>
                <div className="purchase-amount"><span>Frete{delivery && !quote.local ? ` · ${quote.city_label || quote.uf}` : ''}</span><strong>{!quote?.ok ? 'Informe o CEP' : quote.local ? 'A combinar' : shipping === 0 ? 'Grátis' : money(shipping)}</strong></div>
                <ShippingEstimator subtotal={subtotal} compact />
                {coupon && <div className="purchase-amount purchase-discount"><span>Cupom {coupon.code}</span><strong>− {money(coupon.discountAmount)}</strong></div>}
                <div className="purchase-amount purchase-total"><span>{quote?.ok ? 'Total estimado' : 'Total sem frete'}</span><strong>{money(total)}</strong></div>
                {hasUnavailable ? <p className="purchase-error" role="alert">Remova os produtos indisponíveis para continuar.</p> : invalidPrice ? <p className="purchase-error" role="alert">Remova os produtos sem preço para continuar.</p> : <Link to="/checkout" className="purchase-primary">Continuar para entrega <ArrowRight size={18} /></Link>}
                <p className="purchase-hint"><LockKeyhole size={14} /> Pagamento seguro pelo Mercado Pago. Você confirma o valor final na revisão.</p>
                <Link to="/produtos" className="purchase-continue">Escolher mais produtos</Link>
            </aside></div>}
    </div>
        {canCheckout && <div className="purchase-sticky" aria-hidden={false}>
            <div><small>{quote?.ok ? 'Total estimado' : 'Total sem frete'}</small><strong>{money(total)}</strong></div>
            <Link to="/checkout" className="purchase-primary">Continuar <ArrowRight size={18} /></Link>
        </div>}
    </section></StoreLayout>;
}
