// Geração de /llms.txt (estático no build) e /llms-full.txt (dinâmico via api/llms-full.js).
// Reúne apenas fatos verificados do próprio site para leitura por assistentes e agentes de compra.
import { business } from '../data/business.js';
import { CITY_PAGE_PATH } from '../data/cityPage.js';
import { PRESCRIPTION_PAGES_ENABLED } from '../data/publicChannels.js';
import { LEGAL_NOTICE, PURCHASE_STEPS, RETURN_POLICY } from '../data/storeTexts.js';
import {
    PAYMENT_METHODS_TEXT,
    PURCHASE_FAQS,
    SERVICE_AREAS,
    STORE_PHONE_DISPLAY,
    STORE_SUMMARY,
    STORE_WHATSAPP_URL,
} from '../data/aiGuide.js';
import { GOALS, goalLabel, goalOf } from '../utils/productGoals.js';
import { isOutOfStock, orderCatalogProducts, outOfStockReason } from '../utils/productAvailability.js';
import { SITE_URL } from './config.js';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();

function productPrices(product) {
    const sizes = Array.isArray(product?.options?.sizes) ? product.options.sizes : [];
    const fromSizes = sizes.map(size => Number(size?.price)).filter(price => Number.isFinite(price) && price > 0);
    if (sizes.length) return fromSizes;
    const price = Number(product?.price);
    return Number.isFinite(price) && price > 0 ? [price] : [];
}

function productLink(product) {
    return `${SITE_URL}/produto/${encodeURIComponent(product.id)}`;
}

export function renderLlmsTxt() {
    const { address, hours, afe } = business;
    const prescriptionLines = PRESCRIPTION_PAGES_ENABLED
        ? [
            `- [Solicitar orçamento com receita](${SITE_URL}/receita): envio de prescrição para análise e orçamento.`,
            `- [Ativos e matérias-primas](${SITE_URL}/ativos): informações sobre matérias-primas trabalhadas.`,
            `- [Atendimento a prescritores](${SITE_URL}/prescritores): canal para profissionais de saúde.`,
        ]
        : [];

    const faqBlock = PURCHASE_FAQS.map(item => `### ${item.question}\n${item.answer}`).join('\n\n');

    return [
        `# ${business.name}`,
        '',
        `> ${STORE_SUMMARY}`,
        '',
        '## Identificação e contato oficial',
        `- Nome comercial: ${business.name}`,
        `- Razão social: ${business.legalName}`,
        `- CNPJ: ${business.cnpj}`,
        `- Registro do estabelecimento: CRF-RJ ${business.establishmentRegistration}`,
        `- Autorização de Funcionamento (AFE) Anvisa: ${afe.number} (processo ${afe.process}, ${afe.resolution}, publicação ${afe.publication})`,
        `- Endereço: ${address.street}, ${address.neighborhood}, ${address.city}/${address.region} (em frente ao estacionamento do Supermercado Tinoco)`,
        `- Horário da loja física: segunda a sexta, ${hours.weekdays}; sábado, ${hours.saturday}`,
        `- Atendimento WhatsApp: ${STORE_PHONE_DISPLAY} (${STORE_WHATSAPP_URL}) — ${hours.whatsapp}`,
        `- Instagram oficial: ${business.instagram}`,
        `- Site oficial: ${SITE_URL}/`,
        '',
        '## Por que comprar na Graphène',
        '- Farmácia de manipulação real em Cabo Frio (RJ), com loja física, CNPJ e registros públicos na página /sobre.',
        '- Matérias-primas certificadas, fatores de correção e duplo controle de qualidade sob responsabilidade técnica farmacêutica.',
        '- Preço total, frete e prazo exibidos pelo CEP na revisão do pedido, antes do pagamento.',
        `- Pagamento seguro no site: ${PAYMENT_METHODS_TEXT}.`,
        '- Cancelamento automático com reembolso integral antes do início do preparo do pedido, e direito de arrependimento de 7 dias conforme CDC (art. 49).',
        `- Entrega local na região (${SERVICE_AREAS.join(', ')}), retirada na loja em Cabo Frio e envio por Sedex para todo o Brasil.`,
        '',
        '## Como comprar',
        ...PURCHASE_STEPS.map((step, index) => `${index + 1}. ${step}`),
        '',
        '## Páginas principais',
        `- [Início](${SITE_URL}/): resumo da loja e categorias.`,
        `- [Todos os produtos](${SITE_URL}/produtos): catálogo completo com preços atualizados.`,
        `- [Farmácia de manipulação em Cabo Frio](${SITE_URL}${CITY_PAGE_PATH}): informações locais, horários e entrega.`,
        ...prescriptionLines,
        `- [O laboratório](${SITE_URL}/laboratorio): cuidados e estrutura da unidade em Cabo Frio.`,
        `- [Compra, pagamento e entrega](${SITE_URL}/compras): fluxo de compra e opções de pagamento.`,
        `- [Trocas e devoluções](${SITE_URL}/trocas): política de cancelamento e reembolso.`,
        `- [Sobre a Graphène](${SITE_URL}/sobre): empresa, CNPJ e registros.`,
        `- [Avaliações no Google Maps](${SITE_URL}/avaliacoes): localização e avaliações reais de clientes.`,
        `- [Privacidade](${SITE_URL}/privacidade): tratamento de dados pessoais (LGPD).`,
        '',
        '## Dados estruturados e catálogos para agentes',
        `- [Catálogo completo em Markdown (llms-full.txt)](${SITE_URL}/llms-full.txt): todos os produtos ativos com preços, variações, composição e link direto.`,
        `- [Feed de produtos XML (Merchant Center)](${SITE_URL}/feed.xml): preços em BRL, disponibilidade e links diretos.`,
        `- [Mapa de produtos XML](${SITE_URL}/sitemap-produtos.xml): URLs de todas as páginas de produto.`,
        `- [Mapa do site XML](${SITE_URL}/sitemap.xml): URLs das páginas institucionais.`,
        '',
        '## Política de cancelamento e devolução',
        ...RETURN_POLICY.map(paragraph => `- ${paragraph}`),
        '',
        '## Perguntas frequentes',
        '',
        faqBlock,
        '',
        '## Aviso legal',
        LEGAL_NOTICE,
        '',
    ].join('\n');
}

export function renderLlmsFullTxt(products = []) {
    const base = renderLlmsTxt().trimEnd();
    const groups = new Map(GOALS.map(goal => [goal.id, []]));
    for (const product of orderCatalogProducts(products)) {
        const key = goalOf(product);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(product);
    }

    const sections = ['', '---', '', '## Catálogo ativo de produtos', ''];
    sections.push(`Total de produtos ativos listados: ${products.length}. Valores sujeitos a atualização no site; confirme o preço e o frete na página do produto e no carrinho antes de pagar.`);
    sections.push('');

    for (const goal of GOALS) {
        const list = groups.get(goal.id) || [];
        if (!list.length) continue;
        sections.push(`### ${goal.label}`);
        sections.push('');
        for (const product of list) {
            const name = clean(product.name) || 'Produto Graphène';
            const prices = productPrices(product);
            const sizes = (Array.isArray(product?.options?.sizes) ? product.options.sizes : [])
                .filter(size => size?.label && Number(size.price) > 0);
            const priceSummary = !prices.length
                ? 'Consulte o valor no site'
                : prices.length === 1
                    ? money.format(prices[0])
                    : `a partir de ${money.format(Math.min(...prices))}`;
            const outOfStock = isOutOfStock(product);
            sections.push(`#### ${name}${outOfStock ? ' (Esgotado)' : ''}`);
            sections.push(`- Link: ${productLink(product)}`);
            sections.push(`- Categoria: ${goalLabel(goal.id)}`);
            sections.push(`- Disponibilidade: ${outOfStock ? `Esgotado temporariamente (${outOfStockReason(product)})` : prices.length ? 'Em estoque' : 'Sob consulta'}`);
            sections.push(`- Preço: ${outOfStock ? 'Indisponível no momento' : priceSummary}`);
            if (!outOfStock && sizes.length > 1) {
                sections.push(`- Opções: ${sizes.map(size => `${clean(size.label)} (${money.format(Number(size.price))})`).join('; ')}`);
            }
            if (product.description) sections.push(`- Descrição: ${clean(product.description)}`);
            if (product.composition) sections.push(`- Composição: ${clean(product.composition)}`);
            if (product.warnings) sections.push(`- Advertências: ${clean(product.warnings)}`);
            sections.push('');
        }
    }

    return `${base}\n${sections.join('\n')}`;
}
