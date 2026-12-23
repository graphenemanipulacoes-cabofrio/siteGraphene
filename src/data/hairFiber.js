// Hair Fiber Complex: dados da página /hair-fiber-complex, copiados do rótulo e do cadastro (produto 77, código HFC01).
// Usados na página 3D e no HTML que abre sem JavaScript. Só descrevem o produto: nada de promessa de resultado.
export const HAIR_FIBER = {
    id: 77,
    code: 'HFC01',
    path: '/hair-fiber-complex',
    name: 'Hair Fiber Complex',
    image: '/assets/products/hair-fiber-complex.webp',
    capsules: 60,
    days: 30,
    storage: 'Conservar em local seco e fresco, ao abrigo da luz. Manter fora do alcance de crianças.',
};

// Do maior peso para o menor. mg por cápsula.
export const ACTIVES = [
    { name: 'Colágeno hidrolisado', short: 'Colágeno', mg: 500, dose: '500 mg', color: '#f7efdc', note: 'Quase dois terços do peso dos ativos.' },
    { name: 'Silício orgânico', short: 'Silício', mg: 100, dose: '100 mg', color: '#e9eef1', note: 'A segunda maior dose da cápsula.' },
    { name: 'Vitamina B3', short: 'B3', mg: 50, dose: '50 mg', color: '#f3e2ba', note: 'Também chamada de niacina.' },
    { name: 'Vitamina B1', short: 'B1', mg: 25, dose: '25 mg', color: '#fbf4e2', note: 'É a tiamina.' },
    { name: 'Vitamina B2', short: 'B2', mg: 25, dose: '25 mg', color: '#f7a51c', note: 'Riboflavina. É amarela e pode deixar a urina mais amarela.' },
    { name: 'Vitamina B6', short: 'B6', mg: 25, dose: '25 mg', color: '#f4e6cb', note: 'É a piridoxina.' },
    { name: 'Zinco quelado', short: 'Zinco', mg: 20, dose: '20 mg', color: '#dbe2e8', note: 'Quelado: o mineral vem ligado a aminoácidos.' },
    { name: 'Ferro quelado', short: 'Ferro', mg: 20, dose: '20 mg', color: '#bd7440', note: 'Quelado: o mineral vem ligado a aminoácidos.' },
    { name: 'Biotina', short: 'Biotina', mg: 5, dose: '5 mg', color: '#f2d690', note: 'Também conhecida como vitamina B7.' },
    { name: 'Vitamina B12', short: 'B12', mg: 0.5, dose: '500 mcg', color: '#dc2f48', note: 'Meio miligrama: a menor dose e a única vermelha.' },
];

export const TOTAL_DOSE = '770,5 mg';

export const HAIR_TYPES = [
    { id: 'liso', label: 'Liso' },
    { id: 'ondulado', label: 'Ondulado' },
    { id: 'cacheado', label: 'Cacheado' },
    { id: 'crespo', label: 'Crespo' },
];

export const HAIR_TONES = [
    { id: 'preto', label: 'Preto', color: '#1b1512' },
    { id: 'castanho', label: 'Castanho', color: '#5f3d28' },
    { id: 'ruivo', label: 'Ruivo', color: '#b04a1e' },
    { id: 'loiro', label: 'Loiro', color: '#d3a24c' },
    { id: 'grisalho', label: 'Grisalho', color: '#aba7a4' },
];

export const HAIR_FAQS = [
    { question: 'Como tomar?', answer: 'Duas cápsulas ao dia, com água. É o modo de uso do rótulo.' },
    { question: 'Quanto tempo dura um pote?', answer: 'São 60 cápsulas. Com duas por dia, um pote dura 30 dias.' },
    { question: 'O que quer dizer “quelado”?', answer: 'Que o mineral vem ligado a aminoácidos. Na fórmula, o zinco e o ferro são quelados.' },
    { question: 'Quem precisa falar com o farmacêutico antes?', answer: 'Gestantes, lactantes, menores de 18 anos e quem está em tratamento, usa outro medicamento ou vai fazer exames de sangue. A conversa é pelo WhatsApp ou no balcão.' },
    { question: 'Vocês entregam na minha cidade?', answer: 'Sim. Na Região dos Lagos a entrega é por motoboy ou retirada na loja. Para o resto do Brasil, enviamos pelos Correios.' },
    { question: 'Para que serve o QR code do rótulo?', answer: 'Para pedir de novo. Ele leva o código da fórmula, HFC01, e a equipe já sabe qual é o seu pote.' },
];

const DAY = 86400000;
const spoken = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });

// Último dia com cápsulas, contando hoje como o primeiro.
export const lastDay = (units, today = new Date()) => spoken.format(new Date(today.getTime() + (units * HAIR_FIBER.days - 1) * DAY));
