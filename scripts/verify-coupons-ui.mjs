// Render-only UI regression checks. No customer session, requests or purchases.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

let focused = false;
let search = null;
const coupon = { code: 'SYNTHETIC15', partnerName: 'PARCEIRO', discountType: 'percentage', discountValue: 15, discountAmount: 15, minimumOrderAmount: 0 };
let selection = { userId: 'synthetic', code: coupon.code, draft: coupon.code, coupon, checking: false, error: '' };
const store = { cart: [{ key: 'fixture', id: '1', name: 'Produto sintético', quantity: 1, price: 100 }], subtotal: 100, itemCount: 1, cartReady: true, authReady: true, zip: '', customer: { id: 'synthetic', email: 'synthetic@example.invalid' } };
const order = { id: 'fixture-order-12345678', customer_email: 'synthetic@example.invalid', discount_code: coupon.code, discount_amount: 15, subtotal: 100, total: 85, payment_status: 'paid', created_at: '2026-10-23T12:00:00Z', commission_recipients: { name: 'Parceiro sintético' } };
const finance = { orders: [order], recipients: [], coupons: [], commissions: [], paymentEvents: [], paymentAlerts: [], mercadoPagoConfigured: false };
const server = await createServer({
    configLoader: 'native', server: { middlewareMode: true }, cacheDir: 'node_modules/.vite-coupons-test', optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{ name: 'isolated-coupon-ui', enforce: 'pre', transform(code, id) {
        const path = id.replaceAll('\\', '/').split('?')[0];
        if (path.endsWith('/src/context/StoreContext.jsx')) return { code: `export const useStore=()=>(${JSON.stringify(store)});`, map: null };
        if (path.endsWith('/src/context/CouponContext.jsx')) return { code: `export const useCoupon=()=>({...${JSON.stringify(selection)}, apply(){}, remove(){}, edit(){}});`, map: null };
        if (path.endsWith('/src/components/StoreLayout.jsx')) return { code: 'export default function Layout({children}){return children}', map: null };
        if (path.endsWith('/src/components/CouponPanel.jsx')) return { code: code.replace('useState(false)', `useState(${focused})`).replace('useState(null)', `useState(${JSON.stringify(search)})`), map: null };
        if (path.endsWith('/src/components/AdminFinance.jsx')) return { code: code.replace('useState(true)', 'useState(false)').replace("useState('overview')", "useState('transactions')").replace('useState({ orders: [], recipients: [], coupons: [], commissions: [], paymentEvents: [], paymentAlerts: [], mercadoPagoConfigured: false })', `useState(${JSON.stringify(finance)})`), map: null };
    } }],
});
const render = async path => {
    const Component = (await server.ssrLoadModule(path)).default;
    return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Component)));
};
try {
    // Cupom aplicado: uma linha curta no carrinho e na entrega, sem repetir o quadro inteiro.
    const cart = await render('/src/pages/CartPage.jsx');
    assert.ok(cart.includes('coupon-line') && cart.indexOf('Cupom SYNTHETIC15 aplicado') < cart.indexOf('Produto sintético'), 'carrinho: linha do cupom antes dos produtos');
    assert.ok(cart.includes('85,00')); assert.ok(!cart.includes('Tem cupom de desconto?')); assert.ok(!cart.includes('aria-autocomplete="list"'));
    const checkout = await render('/src/pages/CheckoutPage.jsx');
    assert.ok(checkout.includes('coupon-line') && checkout.indexOf('Cupom SYNTHETIC15 aplicado') < checkout.indexOf('Endereço de entrega'), 'entrega: linha do cupom');
    assert.ok(!checkout.includes('Tem cupom de desconto?')); assert.ok(!checkout.includes('aria-autocomplete="list"')); assert.ok(checkout.includes('Cupom SYNTHETIC15'));
    // Sem cupom: o carrinho mostra o quadro (com o cupom salvo como sugestão); a entrega, só um link que abre o quadro.
    selection = { ...selection, code: '', draft: '', coupon: null, saved: 'SALVO10' }; server.moduleGraph.invalidateAll();
    const cartEmpty = await render('/src/pages/CartPage.jsx');
    assert.ok(cartEmpty.includes('Tem cupom de desconto?') && cartEmpty.includes('aria-autocomplete="list"') && cartEmpty.includes('autoCapitalize="characters"') && cartEmpty.includes('SALVO10'));
    const checkoutEmpty = await render('/src/pages/CheckoutPage.jsx');
    assert.ok(checkoutEmpty.includes('class="coupon-toggle"') && checkoutEmpty.includes('aria-expanded="false"'), 'entrega: cupom recolhido');
    assert.ok(!checkoutEmpty.includes('aria-autocomplete="list"') && !checkoutEmpty.includes('SALVO10'), 'entrega: sem quadro nem cupom salvo');
    selection = { ...selection, draft: 'DIGITADO' }; server.moduleGraph.invalidateAll();
    assert.ok((await render('/src/pages/CheckoutPage.jsx')).includes('aria-autocomplete="list"'), 'entrega: busca digitada fica à vista');
    selection = { ...selection, code: coupon.code, draft: coupon.code, coupon, saved: undefined }; server.moduleGraph.invalidateAll();
    // O SDK do Mercado Pago nunca entra no checkout pelo topo do módulo: só o pagamento, sob demanda.
    const checkoutSource = readFileSync('src/pages/CheckoutPage.jsx', 'utf8');
    assert.doesNotMatch(checkoutSource, /from\s+['"]@mercadopago\//, 'CheckoutPage não importa o SDK do Mercado Pago');
    assert.match(checkoutSource, /const OrderPayment = lazy\(\(\) => import\('\.\.\/components\/payment\/OrderPayment'\)\)/, 'pagamento carregado com lazy');
    assert.doesNotMatch(readFileSync('src/components/payment/OrderPayment.jsx', 'utf8'), /from\s+['"]@mercadopago\//);
    const admin = await render('/src/components/AdminFinance.jsx');
    for (const text of ['Vendas e cupons', 'Buscar cupom, parceiro, cliente ou pedido', 'Exportar seleção CSV', 'Apenas pedidos com cupom', 'SYNTHETIC15', 'Parceiro sintético', '300 mais recentes']) assert.ok(admin.includes(text), text);
    focused = true; selection = { ...selection, code: '', draft: 'SYN', coupon: null }; search = { query: 'SYN', items: [coupon] }; server.moduleGraph.invalidateAll();
    const suggestions = await render('/src/components/CouponPanel.jsx');
    assert.ok(suggestions.includes('role="listbox"')); assert.ok(suggestions.includes('role="option"')); assert.ok(suggestions.includes('aria-expanded="true"')); assert.ok(suggestions.includes('PARCEIRO')); assert.ok(suggestions.includes('15% de desconto'));
    selection.draft = 'SY'; server.moduleGraph.invalidateAll();
    const short = await render('/src/components/CouponPanel.jsx');
    assert.ok(!short.includes('role="listbox"')); assert.ok(short.includes('aria-expanded="false"'));
    selection = { ...selection, code: 'SYNTHETIC15', draft: 'SYNTHETIC15', error: 'Cupom não disponível.' }; focused = false; server.moduleGraph.invalidateAll();
    const invalid = await render('/src/components/CouponPanel.jsx'); assert.ok(invalid.includes('role="alert"')); assert.ok(!invalid.includes('SYNTHETIC15 aplicado'));
    // Cupom salvo de compra anterior: aparece como sugestão para usar, sem estar aplicado.
    selection = { ...selection, code: '', draft: '', coupon: null, error: '', saved: 'SALVO10' }; server.moduleGraph.invalidateAll();
    const savedPanel = await render('/src/components/CouponPanel.jsx');
    assert.ok(savedPanel.includes('Você tem um cupom salvo') && savedPanel.includes('SALVO10') && savedPanel.includes('>Usar</button>'), 'sugestão do cupom salvo');
    assert.ok(!savedPanel.includes('aplicado'), 'cupom salvo não aparece como aplicado');
    console.log('Coupon UI render checks passed: prominent cart/checkout placement, uppercase hints, visible applied discount, accessible suggestions at 3 characters, no fake success, saved coupon offered (not applied), partner attribution and finance filters/export, Mercado Pago SDK only loaded on demand.');
} finally { await server.close(); }
