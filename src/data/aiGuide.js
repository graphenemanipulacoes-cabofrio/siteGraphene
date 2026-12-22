// Fatos públicos verificados da Graphène usados nos dados estruturados (JSON-LD),
// nas perguntas frequentes visíveis e nos arquivos para leitura por IAs (/llms.txt e /llms-full.txt).
// Horários e telefone vêm sempre de business.js (verify-hours.mjs).
import { business } from './business.js';

const formatRange = value => {
    const [opens, closes] = value.split(' – ').map(part => part.replace(/^0/, ''));
    return `das ${opens} às ${closes}`;
};

export const STORE_PHONE_DISPLAY = business.telephone.replace(/^\+55-(\d{2})-(\d{5})-(\d{4})$/, '($1) $2-$3');
export const STORE_WHATSAPP_URL = `https://wa.me/${business.telephone.replace(/\D/g, '')}`;
export const PAYMENT_METHODS_TEXT = 'Pix e cartão de crédito (Visa, Mastercard, Amex, Elo e Hipercard) via Mercado Pago';

export const STORE_SUMMARY =
    'Farmácia de manipulação em Cabo Frio (RJ) com atendimento farmacêutico, matérias-primas certificadas, fatores de correção e duplo controle de qualidade. Venda online de suplementos, vitaminas e cuidados com a pele, orçamento de fórmulas sob prescrição pelo WhatsApp ou pelo site, retirada na loja em Cabo Frio e entrega para todo o Brasil via Sedex.';

// Sem comparação pública de valores/mínimos de frete entre cidades (regra do dono em 01/12/2026):
// o valor e o prazo aparecem para o CEP informado antes do pagamento.
export const SERVICE_AREAS = [
    'Cabo Frio',
    'Unamar',
    'Tamoios',
    'Arraial do Cabo',
    'Búzios',
    'São Pedro da Aldeia',
    'Barra de São João',
    'Rio das Ostras',
    'Macaé',
    'Iguaba Grande',
    'Araruama',
    'Saquarema',
    'Campos dos Goytacazes',
];

export const PURCHASE_FAQS = [
    {
        question: 'Como comprar online na Graphène Manipulações?',
        answer: 'Escolha os produtos no catálogo (/produtos), adicione ao carrinho, entre ou crie uma conta, informe o endereço de entrega para conferir valor e prazo antes de pagar e finalize por Pix ou cartão de crédito, com processamento do Mercado Pago.',
    },
    {
        question: 'Quais formas de pagamento são aceitas?',
        answer: `${PAYMENT_METHODS_TEXT}. O total com frete e eventuais descontos é exibido na revisão antes da confirmação.`,
    },
    {
        question: 'A Graphène entrega para outras cidades e para todo o Brasil?',
        answer: 'Sim. Há entrega local na Região dos Lagos e cidades próximas (como Cabo Frio, Arraial do Cabo, Búzios, São Pedro da Aldeia, Rio das Ostras e Macaé), retirada na loja no Centro de Cabo Frio e envio por Sedex para todo o Brasil. O valor e o prazo são calculados pelo CEP antes do pagamento.',
    },
    {
        question: 'Posso enviar receita médica para orçamento?',
        answer: `Sim. Você pode enviar sua prescrição pela página de orçamento (/receita) ou pelo WhatsApp ${STORE_PHONE_DISPLAY}. Medicamentos sujeitos a prescrição só são dispensados mediante receita e avaliação farmacêutica.`,
    },
    {
        question: 'Como funciona o cancelamento ou devolução?',
        answer: 'Em Minha conta, você pode solicitar o cancelamento do pedido pago. Se a farmácia ainda não começou a preparar, o cancelamento é automático com reembolso integral pelo mesmo meio de pagamento. Para compras fora do estabelecimento, aplica-se também o direito de arrependimento de 7 dias previsto no artigo 49 do Código de Defesa do Consumidor.',
    },
    {
        question: 'Qual é o endereço e o horário de atendimento da Graphène em Cabo Frio?',
        answer: `A loja fica na ${business.address.street}, ${business.address.neighborhood}, ${business.address.city}/${business.address.region}, em frente ao estacionamento do Supermercado Tinoco. Horário da loja: segunda a sexta, ${formatRange(business.hours.weekdays)}; sábado, ${formatRange(business.hours.saturday)}. WhatsApp ${STORE_PHONE_DISPLAY} ${business.hours.whatsapp}.`,
    },
];
