import { useId } from 'react';
import { Check, LoaderCircle, TicketPercent } from 'lucide-react';
import { useCoupon } from '../context/CouponContext';
import { couponRate, normalizeCoupon, percentLabel } from '../lib/couponsApi';
import { money } from '../utils/commerce';
import { partnerFirstName } from '../utils/couponDisplay';
import '../styles/coupons.css';

// Cupom de desconto logo acima do botão de compra: funciona sem login e
// mostra na hora o desconto deste produto. O mesmo cupom segue para o carrinho.
export default function ProductCoupon({ productId }) {
    const { code, draft, edit, coupon, checking, error, apply, remove } = useCoupon();
    const id = useId();
    const query = draft.trim();
    const rate = couponRate(coupon, productId);
    const special = coupon?.productRates?.some(item => String(item.productId) === String(productId));
    const submit = event => { event.preventDefault(); if (query.length >= 3 && !checking) apply(query); };

    const partner = partnerFirstName(coupon?.partnerName) || coupon?.partnerName;
    if (coupon) {
        const summary = rate > 0
            ? `${percentLabel(rate)} de desconto neste produto${special ? ' (especial)' : ''}`
            : `${money(coupon.discountValue)} de desconto no total`;
        return <section className="product-coupon is-applied" aria-labelledby={`${id}-title`}>
            <div className="product-coupon-compact">
                <Check size={18} aria-hidden="true" />
                <div>
                    <h2 id={`${id}-title`}>Cupom {coupon.code} aplicado</h2>
                    <p>{summary}{partner ? ` · Indicação de ${partner}` : ''}</p>
                </div>
                <button type="button" onClick={remove}>Trocar</button>
            </div>
        </section>;
    }

    return <section className="product-coupon" aria-labelledby={`${id}-title`}>
        <div className="product-coupon-head">
            <span className="product-coupon-icon"><TicketPercent size={22} aria-hidden="true" /></span>
            <div>
                <h2 id={`${id}-title`}>Tem cupom de desconto?</h2>
                <p>Digite o cupom aqui e veja na hora o preço com desconto.</p>
            </div>
        </div>
        {/* O cupom salvo de compras anteriores é sugerido só no carrinho, para não aparecer em toda tela. */}
        <form className="product-coupon-form" onSubmit={submit}>
            <label className="product-coupon-hidden" htmlFor={`${id}-input`}>Código do cupom</label>
            <input id={`${id}-input`} value={draft} onChange={event => edit(normalizeCoupon(event.target.value))} placeholder="DIGITE SEU CUPOM"
                maxLength={40} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} aria-describedby={`${id}-status`} />
            <button type="submit" disabled={query.length < 3 || checking} aria-busy={checking}>
                {checking ? <LoaderCircle size={17} className="spin" aria-label="Validando cupom" /> : 'Aplicar'}
            </button>
        </form>
        <div id={`${id}-status`} aria-live="polite">
            {checking && <p className="product-coupon-note">Validando {code}…</p>}
            {error && !checking && <p className="product-coupon-note is-error" role="alert">{error}</p>}
        </div>
    </section>;
}
