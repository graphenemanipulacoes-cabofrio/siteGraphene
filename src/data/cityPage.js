// Página institucional "Farmácia de manipulação em Cabo Frio", pedida pelo dono (Rodrigo, 21/12/2026)
// para a busca do Google. O texto é o que ele enviou; o horário vem de business.js.
import { business } from './business.js';

export const CITY_PAGE_PATH = '/farmacia-de-manipulacao-cabo-frio';
export const CITY_PAGE_H1 = 'Farmácia de manipulação em Cabo Frio';

// Converte o intervalo de business.js em texto corrido ("das Xh às Yh").
const range = value => {
    const [opens, closes] = value.split(' – ').map(part => part.replace(/^0/, ''));
    return `das ${opens} às ${closes}`;
};

const phone = business.telephone.replace(/^\+55-(\d{2})-(\d{5})-(\d{4})$/, '($1) $2-$3');

export const CITY_PAGE_SECTIONS = [
    {
        title: null,
        text: 'A GRAPHENE é a farmácia de manipulação de Cabo Frio localizada na Rua Itajuru, 300, lojas 5 e 6, Centro, em frente ao estacionamento do Supermercado Tinoco.',
    },
    {
        title: 'Manipulação sob prescrição',
        text: 'Manipulamos medicamentos e suplementos sob prescrição, com matérias-primas certificadas, fatores de correção e duplo controle de qualidade, sob responsabilidade técnica farmacêutica.',
    },
    {
        title: 'Horários e atendimento',
        text: `Horários: segunda a sexta, ${range(business.hours.weekdays)}; sábado, ${range(business.hours.saturday)}. Atendimento pelo WhatsApp ${phone} ${business.hours.whatsapp}.`,
    },
    {
        title: 'Entrega em Cabo Frio, região e todo o Brasil',
        text: 'Entregamos em Cabo Frio, Arraial do Cabo, Búzios, São Pedro da Aldeia e região, e enviamos por Sedex para todo o Brasil. Envie sua receita pelo WhatsApp e receba seu orçamento.',
    },
];
