// Avisos automáticos quando um pedido passa para pago (decision === 'paid' na apply_mp_payment).
// 1) E-mail de confirmação ao cliente (Resend: RESEND_API_KEY + ORDER_EMAIL_FROM).
// 2) Aviso de pedido pago para a farmácia/administradores (mesmo Resend, para ORDER_ALERT_EMAILS ou admins.email).
// 3) Webhook opcional (ORDER_PAID_WEBHOOK_URL, assinado com ORDER_PAID_WEBHOOK_SECRET se existir).
// Nunca interrompe nem atrasa a confirmação do pagamento: falhas são registradas sem dados pessoais.

const orderNotifyEmailPattern = /^[^@\s\r\n]+@[^@\s\r\n]+\.[^@\s\r\n]+$/;
const orderNotifyDefaultSite = 'https://www.graphenemanipulacoes.com.br';
const orderNotifyStoreAddress = 'Rua Itajuru, 300, Lojas 5 e 6, Centro, Cabo Frio/RJ';
const orderNotifyWhatsAppNumber = '5522999361256';
const orderNotifyLogoUrl = 'https://www.graphenemanipulacoes.com.br/assets/brand/graphene-logo.png';

const orderNotifyEscapeHtml = (value: unknown) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const orderNotifyMoney = (value: unknown) => {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `R$ ${safe.toFixed(2).replace('.', ',')}`;
};

const orderNotifyCode = (id: unknown) => String(id ?? '').slice(-8).toUpperCase();

const orderNotifySiteUrl = () => {
  const raw = (Deno.env.get('SITE_URL') || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(raw) ? raw : orderNotifyDefaultSite;
};

const orderNotifyValidEmail = (value: unknown) => {
  const clean = String(value ?? '').trim().toLowerCase();
  return clean.length > 0 && clean.length <= 320 && orderNotifyEmailPattern.test(clean) ? clean : '';
};

const orderNotifyDateTime = (iso: unknown) => {
  if (!iso) return '';
  const ts = Date.parse(String(iso));
  if (!Number.isFinite(ts)) return '';
  const date = new Date(ts);
  const day = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  const time = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  return `${day} às ${time} (horário de Brasília)`;
};

// deno-lint-ignore no-explicit-any
const orderNotifyPaymentLabel = (order: any) => {
  const raw = String(order?.payment_method || '').toLowerCase();
  const methodId = String(order?.payment_details?.method_id || '').toLowerCase();
  const installments = Number(order?.payment_details?.installments || 0);
  if (raw === 'pix' || methodId === 'pix' || raw === 'bank_transfer') return 'Pix';
  if (raw === 'credit_card' || raw === 'card') {
    if (Number.isInteger(installments) && installments > 1) return `Cartão de crédito em ${installments}x`;
    return 'Cartão de crédito à vista';
  }
  if (raw === 'debit_card') return 'Cartão de débito';
  if (raw === 'ticket' || methodId === 'bolbradesco') return 'Boleto';
  return 'Mercado Pago';
};

// deno-lint-ignore no-explicit-any
const orderNotifyVariant = (variant: any) => {
  if (!variant || typeof variant !== 'object') return '';
  return [variant.size_label || variant.sizeLabel, variant.flavor_label || variant.flavorLabel]
    .map(part => String(part || '').trim())
    .filter(Boolean)
    .join(' · ');
};

// deno-lint-ignore no-explicit-any
const orderNotifyDelivery = (order: any) => {
  const shipping = order?.shipping_address && typeof order.shipping_address === 'object' ? order.shipping_address : {};
  const delivery = shipping.delivery && typeof shipping.delivery === 'object' ? shipping.delivery : null;
  const local = Boolean(delivery?.local);
  const shippingAmount = Number(order?.shipping_amount ?? 0);
  const priceLabel = local ? 'A combinar' : (!Number.isFinite(shippingAmount) || shippingAmount <= 0 ? 'Grátis' : orderNotifyMoney(shippingAmount));
  const title = local ? 'Região dos Lagos: entrega local' : String(delivery?.label || 'Entrega');
  const days = !local && Number(delivery?.days_min) > 0 && Number(delivery?.days_max) > 0
    ? `${delivery.days_min} a ${delivery.days_max} dias úteis após a postagem`
    : '';
  const streetRaw = String(shipping.address || '').trim();
  const neighborhood = String(shipping.neighborhood || '').trim();
  const street = neighborhood && streetRaw.includes(',') ? streetRaw.split(',')[0].trim() : streetRaw;
  const number = String(shipping.number || '').trim();
  const complement = String(shipping.complement || '').trim();
  const line1 = [street, number].filter(Boolean).join(', ') + (complement ? ` · ${complement}` : '');
  const cityState = [String(shipping.city || '').trim(), String(shipping.state || '').trim()].filter(Boolean).join('/');
  const line2 = [neighborhood, cityState].filter(Boolean).join(' · ');
  const zipDigits = String(shipping.zip || '').replace(/\D/g, '').slice(0, 8);
  const zip = zipDigits.length === 8 ? `${zipDigits.slice(0, 5)}-${zipDigits.slice(5)}` : String(shipping.zip || '').trim();
  const phone = String(shipping.phone || '').trim();
  const phoneDigits = phone.replace(/\D/g, '');
  const whatsappLink = phoneDigits.length >= 10 && phoneDigits.length <= 13
    ? `https://wa.me/${phoneDigits.startsWith('55') ? phoneDigits : `55${phoneDigits}`}`
    : '';
  return {
    name: String(shipping.name || '').trim(),
    line1,
    line2,
    zip,
    cityState,
    phone,
    whatsappLink,
    local,
    title,
    days,
    priceLabel,
  };
};

// deno-lint-ignore no-explicit-any
const orderNotifyItemsRowsHtml = (items: any[]) => items.map(item => {
  const name = orderNotifyEscapeHtml(item?.product_name || 'Produto');
  const variant = orderNotifyVariant(item?.variant);
  const qty = Math.max(1, Number(item?.quantity || 1));
  const unit = Number(item?.unit_price || 0);
  const total = orderNotifyMoney(qty * unit);
  return `<tr>
    <td style="padding:10px 0;border-bottom:1px solid #e5edf2;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;color:#16202e;">
      <strong>${name}</strong>${variant ? `<br><span style="font-size:12px;color:#5a6875;">${orderNotifyEscapeHtml(variant)}</span>` : ''}<br>
      <span style="font-size:12px;color:#5a6875;">${qty} × ${orderNotifyEscapeHtml(orderNotifyMoney(unit))}</span>
    </td>
    <td align="right" valign="top" style="padding:10px 0 10px 12px;border-bottom:1px solid #e5edf2;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:#08141d;white-space:nowrap;">${orderNotifyEscapeHtml(total)}</td>
  </tr>`;
}).join('');

// deno-lint-ignore no-explicit-any
const orderNotifyItemsText = (items: any[]) => items.map(item => {
  const variant = orderNotifyVariant(item?.variant);
  const qty = Math.max(1, Number(item?.quantity || 1));
  const unit = Number(item?.unit_price || 0);
  return `- ${item?.product_name || 'Produto'}${variant ? ` (${variant})` : ''}: ${qty} × ${orderNotifyMoney(unit)} = ${orderNotifyMoney(qty * unit)}`;
}).join('\n');

// deno-lint-ignore no-explicit-any
export function buildCustomerOrderEmail(order: any, siteUrl = orderNotifyDefaultSite) {
  const code = orderNotifyCode(order?.id);
  const items = Array.isArray(order?.order_items) ? order.order_items : [];
  const delivery = orderNotifyDelivery(order);
  const paymentLabel = orderNotifyPaymentLabel(order);
  const paidAt = orderNotifyDateTime(order?.paid_at || order?.created_at);
  const orderUrl = `${siteUrl}/pedido/retorno?pedido=${encodeURIComponent(String(order?.id || ''))}`;
  const waMessage = encodeURIComponent(`Olá! Confirmei o pedido #${code} no site da Graphène e gostaria de acompanhar a entrega.`);
  const waUrl = `https://wa.me/${orderNotifyWhatsAppNumber}?text=${waMessage}`;
  const discount = Number(order?.discount_amount || 0);
  const nextStepText = delivery.local
    ? `Como a entrega é na Região dos Lagos, nossa equipe vai combinar com você pelo WhatsApp o envio por motoboy ou a retirada na loja (${orderNotifyStoreAddress}).`
    : delivery.days
      ? `Assim que o pedido for postado, o código de rastreio ficará disponível em Minha conta. Prazo estimado: ${delivery.days}.`
      : 'Assim que o pedido for postado, o código de rastreio ficará disponível em Minha conta.';

  const subject = `Pedido #${code} confirmado — Graphène Manipulações`;
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${orderNotifyEscapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef3f6;">
  <div style="display:none;max-height:0;overflow:hidden;color:#eef3f6;">Recebemos o pagamento do seu pedido #${orderNotifyEscapeHtml(code)} na Graphène Manipulações.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef3f6;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border-radius:12px;overflow:hidden;background:#ffffff;">
        <tr><td align="center" bgcolor="#08141d" style="background:#08141d;padding:24px;">
          <img src="${orderNotifyLogoUrl}" width="170" alt="Graphène Manipulações" style="display:block;width:170px;max-width:100%;height:auto;border:0;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:bold;">
        </td></tr>
        <tr><td style="padding:30px 28px 12px;font-family:Arial,Helvetica,sans-serif;color:#16202e;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:bold;letter-spacing:0.08em;text-transform:uppercase;color:#065b98;">Pedido #${orderNotifyEscapeHtml(code)}</p>
          <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;color:#08141d;">Pagamento confirmado</h1>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.55;">Olá${delivery.name ? `, ${orderNotifyEscapeHtml(delivery.name.split(/\s+/)[0])}` : ''}! Recebemos o pagamento do seu pedido na Graphène Manipulações.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f8fa;border:1px solid #dde6ec;border-radius:8px;">
            <tr><td style="padding:14px 16px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#16202e;">
              <strong>Pagamento:</strong> ${orderNotifyEscapeHtml(paymentLabel)}<br>
              ${paidAt ? `<strong>Confirmado em:</strong> ${orderNotifyEscapeHtml(paidAt)}<br>` : ''}
              <strong>Total pago:</strong> ${orderNotifyEscapeHtml(orderNotifyMoney(order?.total))}
            </td></tr>
          </table>
        </td></tr>
        ${items.length ? `<tr><td style="padding:14px 28px 6px;font-family:Arial,Helvetica,sans-serif;">
          <h2 style="margin:0 0 8px;font-size:15px;color:#08141d;">Resumo do pedido</h2>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            ${orderNotifyItemsRowsHtml(items)}
            <tr><td style="padding:10px 0 4px;font-size:13px;color:#5a6875;">Produtos</td><td align="right" style="padding:10px 0 4px;font-size:13px;color:#16202e;">${orderNotifyEscapeHtml(orderNotifyMoney(order?.subtotal ?? order?.total))}</td></tr>
            <tr><td style="padding:4px 0;font-size:13px;color:#5a6875;">Entrega</td><td align="right" style="padding:4px 0;font-size:13px;color:#16202e;">${orderNotifyEscapeHtml(delivery.priceLabel)}</td></tr>
            ${discount > 0 ? `<tr><td style="padding:4px 0;font-size:13px;color:#065b98;">Cupom ${orderNotifyEscapeHtml(order?.discount_code || '')}</td><td align="right" style="padding:4px 0;font-size:13px;color:#065b98;font-weight:bold;">− ${orderNotifyEscapeHtml(orderNotifyMoney(discount))}</td></tr>` : ''}
            <tr><td style="padding:10px 0 0;border-top:1px solid #dde6ec;font-size:15px;font-weight:bold;color:#08141d;">Total pago</td><td align="right" style="padding:10px 0 0;border-top:1px solid #dde6ec;font-size:16px;font-weight:bold;color:#08141d;">${orderNotifyEscapeHtml(orderNotifyMoney(order?.total))}</td></tr>
          </table>
        </td></tr>` : ''}
        <tr><td style="padding:16px 28px 8px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#16202e;">
          <h2 style="margin:0 0 8px;font-size:15px;color:#08141d;">Entrega e próximos passos</h2>
          <p style="margin:0 0 10px;color:#4b5a68;">
            ${delivery.name ? `<strong>${orderNotifyEscapeHtml(delivery.name)}</strong><br>` : ''}
            ${delivery.line1 ? `${orderNotifyEscapeHtml(delivery.line1)}<br>` : ''}
            ${delivery.line2 ? `${orderNotifyEscapeHtml(delivery.line2)}<br>` : ''}
            ${delivery.zip ? `CEP ${orderNotifyEscapeHtml(delivery.zip)}` : ''}
          </p>
          <p style="margin:0 0 10px;color:#4b5a68;">Nossa equipe farmacêutica recebeu seu pedido e vai iniciar a separação ou manipulação.</p>
          <p style="margin:0;color:#4b5a68;">${orderNotifyEscapeHtml(nextStepText)}</p>
        </td></tr>
        <tr><td align="center" style="padding:20px 28px 24px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr><td align="center" bgcolor="#065b98" style="background:#065b98;border-radius:8px;">
              <a href="${orderUrl}" style="display:inline-block;padding:14px 26px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px;">Acompanhar meu pedido</a>
            </td></tr>
          </table>
        </td></tr>
        <tr><td bgcolor="#f5f8fa" style="background:#f5f8fa;padding:20px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#5a6875;">
          <strong style="color:#16202e;">Graphène Manipulações</strong><br>
          ${orderNotifyStoreAddress}<br>
          CNPJ 50.380.346/0001-30<br>
          Dúvidas sobre o pedido #${orderNotifyEscapeHtml(code)}? Fale conosco pelo WhatsApp: <a href="${waUrl}" style="color:#065b98;white-space:nowrap;">(22) 99936-1256</a><br>
          Este é um e-mail automático; não é preciso respondê-lo.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    `Pedido #${code} confirmado — Graphène Manipulações`,
    '',
    `Recebemos o pagamento do seu pedido (${paymentLabel})${paidAt ? ` em ${paidAt}` : ''}.`,
    `Total pago: ${orderNotifyMoney(order?.total)}`,
    '',
    ...(items.length ? ['Produtos:', orderNotifyItemsText(items), ''] : []),
    `Entrega (${delivery.title} — ${delivery.priceLabel}):`,
    [delivery.name, delivery.line1, delivery.line2, delivery.zip ? `CEP ${delivery.zip}` : ''].filter(Boolean).join('\n'),
    '',
    'Próximos passos:',
    '1. Nossa equipe farmacêutica recebeu seu pedido e vai iniciar a separação ou manipulação.',
    `2. ${nextStepText}`,
    '',
    `Acompanhe seu pedido: ${orderUrl}`,
    `WhatsApp da farmácia: (22) 99936-1256`,
  ].join('\n');

  return { subject, html, text };
}

// deno-lint-ignore no-explicit-any
export function buildTeamOrderAlertEmail(order: any, siteUrl = orderNotifyDefaultSite) {
  const code = orderNotifyCode(order?.id);
  const items = Array.isArray(order?.order_items) ? order.order_items : [];
  const delivery = orderNotifyDelivery(order);
  const paymentLabel = orderNotifyPaymentLabel(order);
  const paidAt = orderNotifyDateTime(order?.paid_at || order?.created_at);
  const adminUrl = `${siteUrl}/admin`;
  const discount = Number(order?.discount_amount || 0);
  const subject = `Novo pedido pago #${code} (${orderNotifyMoney(order?.total)}) — Graphène`;

  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${orderNotifyEscapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef3f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef3f6;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border-radius:12px;overflow:hidden;background:#ffffff;">
        <tr><td bgcolor="#08141d" style="background:#08141d;padding:20px 28px;font-family:Arial,Helvetica,sans-serif;color:#ffffff;">
          <strong style="font-size:16px;letter-spacing:0.04em;">GRAPHÈNE · NOVO PEDIDO PAGO</strong>
        </td></tr>
        <tr><td style="padding:24px 28px 10px;font-family:Arial,Helvetica,sans-serif;color:#16202e;">
          <h1 style="margin:0 0 12px;font-size:22px;color:#08141d;">Pedido #${orderNotifyEscapeHtml(code)} · ${orderNotifyEscapeHtml(orderNotifyMoney(order?.total))}</h1>
          ${delivery.local ? '<p style="margin:0 0 14px;padding:10px 12px;background:#eaf4fb;border:1px solid #b5d5ec;border-radius:8px;font-size:13px;color:#08426e;"><strong>Entrega local (Região dos Lagos):</strong> combinar motoboy ou retirada na loja pelo WhatsApp com o cliente.</p>' : ''}
          <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#16202e;">
            <strong>Cliente:</strong> ${orderNotifyEscapeHtml(delivery.name || 'Não informado')}<br>
            <strong>WhatsApp:</strong> ${delivery.whatsappLink ? `<a href="${delivery.whatsappLink}" style="color:#065b98;">${orderNotifyEscapeHtml(delivery.phone)}</a>` : orderNotifyEscapeHtml(delivery.phone || 'Não informado')}<br>
            <strong>Pagamento:</strong> ${orderNotifyEscapeHtml(paymentLabel)}${paidAt ? ` · ${orderNotifyEscapeHtml(paidAt)}` : ''}<br>
            ${discount > 0 ? `<strong>Cupom:</strong> ${orderNotifyEscapeHtml(order?.discount_code || 'Aplicado')} (− ${orderNotifyEscapeHtml(orderNotifyMoney(discount))})<br>` : ''}
            <strong>Entrega:</strong> ${orderNotifyEscapeHtml(delivery.title)} (${orderNotifyEscapeHtml(delivery.priceLabel)})
          </p>
          <p style="margin:0 0 14px;font-size:13px;line-height:1.55;color:#4b5a68;">
            ${[delivery.line1, delivery.line2, delivery.zip ? `CEP ${delivery.zip}` : ''].filter(Boolean).map(orderNotifyEscapeHtml).join('<br>')}
          </p>
          ${items.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${orderNotifyItemsRowsHtml(items)}</table>` : ''}
        </td></tr>
        <tr><td align="center" style="padding:20px 28px 26px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr><td align="center" bgcolor="#065b98" style="background:#065b98;border-radius:8px;">
              <a href="${adminUrl}" style="display:inline-block;padding:13px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px;">Abrir no Painel Admin</a>
            </td></tr>
          </table>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    `Novo pedido pago #${code} — ${orderNotifyMoney(order?.total)}`,
    `Cliente: ${delivery.name || 'Não informado'}`,
    `WhatsApp: ${delivery.phone || 'Não informado'}`,
    `Pagamento: ${paymentLabel}${paidAt ? ` (${paidAt})` : ''}`,
    `Entrega: ${delivery.title} (${delivery.priceLabel})`,
    [delivery.line1, delivery.line2, delivery.zip ? `CEP ${delivery.zip}` : ''].filter(Boolean).join(' — '),
    ...(items.length ? ['', 'Itens:', orderNotifyItemsText(items)] : []),
    '',
    `Painel Admin: ${adminUrl}`,
  ].join('\n');

  return { subject, html, text };
}

// deno-lint-ignore no-explicit-any
export function buildOrderPaidWebhookPayload(order: any, siteUrl = orderNotifyDefaultSite) {
  const items = Array.isArray(order?.order_items) ? order.order_items : [];
  const delivery = orderNotifyDelivery(order);
  const itemCount = items.reduce((sum, item) => sum + Math.max(1, Number(item?.quantity || 1)), 0);
  return {
    type: 'order.paid',
    data: {
      orderId: String(order?.id || ''),
      code: orderNotifyCode(order?.id),
      total: Number(order?.total || 0),
      subtotal: Number(order?.subtotal || 0),
      shippingAmount: Number(order?.shipping_amount || 0),
      discountAmount: Number(order?.discount_amount || 0),
      discountCode: order?.discount_code || null,
      paymentMethod: orderNotifyPaymentLabel(order),
      itemCount,
      localDelivery: delivery.local,
      deliveryTitle: delivery.title,
      cityState: delivery.cityState || null,
      paidAt: order?.paid_at || order?.created_at || null,
      adminUrl: `${siteUrl}/admin`,
    },
  };
}

const orderNotifySafeWebhookUrl = (raw: string) => {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return '';
    return parsed.toString();
  } catch {
    return '';
  }
};

export function orderEmailConfigured() {
  const key = (Deno.env.get('RESEND_API_KEY') || '').trim();
  const from = (Deno.env.get('ORDER_EMAIL_FROM') || '').trim();
  return Boolean(key && from);
}

async function orderNotifyFetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function orderNotifySendResend(apiKey: string, payload: { from: string; to: string[]; subject: string; html: string; text: string }, idempotencyKey: string) {
  const response = await orderNotifyFetchWithTimeout('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  return { ok: response.ok, status: response.status };
}

async function orderNotifySendWebhook(url: string, secret: string, body: unknown) {
  const raw = JSON.stringify(body);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret) {
    const ts = String(Math.floor(Date.now() / 1000));
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sigBytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${ts}.${raw}`)));
    const sigHex = [...sigBytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
    headers['x-graphene-timestamp'] = ts;
    headers['x-graphene-signature'] = `sha256=${sigHex}`;
  }
  const response = await orderNotifyFetchWithTimeout(url, { method: 'POST', headers, body: raw });
  return { ok: response.ok, status: response.status };
}

// deno-lint-ignore no-explicit-any
export async function notifyOrderPaid(admin: any, orderId: string) {
  try {
    const resendKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
    const emailFrom = (Deno.env.get('ORDER_EMAIL_FROM') || '').trim();
    const emailReady = Boolean(resendKey && emailFrom);
    const webhookUrl = orderNotifySafeWebhookUrl((Deno.env.get('ORDER_PAID_WEBHOOK_URL') || '').trim());
    if (!emailReady && !webhookUrl) return { skipped: true };

    const { data: order, error } = await admin.from('orders')
      .select('id,customer_email,subtotal,discount_amount,discount_code,shipping_amount,total,status,payment_status,payment_method,payment_details,paid_at,created_at,shipping_address,order_items(product_name,unit_price,quantity,variant)')
      .eq('id', orderId)
      .maybeSingle();
    if (error || !order || order.payment_status !== 'paid') return { skipped: true };

    const siteUrl = orderNotifySiteUrl();
    const tasks: Array<Promise<void>> = [];

    if (emailReady) {
      const customerEmail = orderNotifyValidEmail(order.customer_email);
      if (customerEmail) {
        const message = buildCustomerOrderEmail(order, siteUrl);
        tasks.push(
          orderNotifySendResend(resendKey, { from: emailFrom, to: [customerEmail], ...message }, `order-paid-customer-${order.id}`)
            .then(res => { if (!res.ok) console.error('order_notify_failed', { orderId: order.id, channel: 'customer_email', status: res.status }); })
            .catch(() => { console.error('order_notify_failed', { orderId: order.id, channel: 'customer_email', status: 0 }); })
        );
      }

      const rawAlerts = (Deno.env.get('ORDER_ALERT_EMAILS') || '').trim();
      let teamEmails = rawAlerts
        ? rawAlerts.split(/[;,]+/).map(orderNotifyValidEmail).filter(Boolean)
        : [];
      if (!teamEmails.length) {
        const { data: adminRows } = await admin.from('admins').select('email');
        teamEmails = (Array.isArray(adminRows) ? adminRows : []).map((row: { email?: unknown }) => orderNotifyValidEmail(row?.email)).filter(Boolean);
      }
      teamEmails = [...new Set(teamEmails)].slice(0, 10);
      if (teamEmails.length) {
        const alert = buildTeamOrderAlertEmail(order, siteUrl);
        tasks.push(
          orderNotifySendResend(resendKey, { from: emailFrom, to: teamEmails, ...alert }, `order-paid-team-${order.id}`)
            .then(res => { if (!res.ok) console.error('order_notify_failed', { orderId: order.id, channel: 'team_email', status: res.status }); })
            .catch(() => { console.error('order_notify_failed', { orderId: order.id, channel: 'team_email', status: 0 }); })
        );
      }
    }

    if (webhookUrl) {
      const webhookSecret = (Deno.env.get('ORDER_PAID_WEBHOOK_SECRET') || '').trim();
      const payload = buildOrderPaidWebhookPayload(order, siteUrl);
      tasks.push(
        orderNotifySendWebhook(webhookUrl, webhookSecret, payload)
          .then(res => { if (!res.ok) console.error('order_notify_failed', { orderId: order.id, channel: 'webhook', status: res.status }); })
          .catch(() => { console.error('order_notify_failed', { orderId: order.id, channel: 'webhook', status: 0 }); })
      );
    }

    await Promise.allSettled(tasks);
    return { skipped: false, channels: tasks.length };
  } catch {
    console.error('order_notify_failed', { orderId, channel: 'internal', status: 0 });
    return { skipped: false, channels: 0 };
  }
}
