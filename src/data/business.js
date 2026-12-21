// Identity transcribed from the supplied CRF-RJ certificate and AFE publication.
// Public opening hours were separately confirmed by the business owner.
export const business = {
    name: 'Graphène Manipulações',
    legalName: 'MEDEIROS CORDEIRO FARMACIA LTDA',
    cnpj: '50.380.346/0001-30',
    address: {
        street: 'Rua Itajuru, 300, Lojas 5 e 6',
        neighborhood: 'Centro',
        city: 'Cabo Frio',
        region: 'RJ',
        country: 'BR',
    },
    telephone: '+55-22-99936-1256',
    instagram: 'https://www.instagram.com/graphene_manipulacoes',
    // Horário oficial (Rodrigo, 21/12/2026): seg a sex 8h–18h, sábado 9h–18h. Único lugar do site com o horário:
    // cabeçalho, rodapé, páginas e SEO leem daqui. scripts/verify-hours.mjs barra horário escrito à mão.
    hours: {
        weekdays: '08h – 18h',
        saturday: '09h – 18h',
        // Atendimento pelo WhatsApp fora do horário da loja (Rodrigo, 21/12/2026).
        whatsapp: 'de segunda a sexta até as 22h',
        specifications: [
            { dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '08:00', closes: '18:00' },
            { dayOfWeek: 'Saturday', opens: '09:00', closes: '18:00' },
        ],
    },
    // Responsável técnico: a anterior saiu da equipe (informado pelo dono em 11/11/2026). O novo é
    // Rodrigo Medeiros; o site só mostra este bloco quando nome e CRF estiverem preenchidos, por exemplo:
    // pharmacist: { name: 'Rodrigo Medeiros', role: 'Responsável técnico', profession: 'Farmacêutico', registration: 'número do CRF-RJ' },
    // Nunca preencher sem o número confirmado pelo dono.
    pharmacist: null,
    establishmentRegistration: '27915',
    certificate: { issued: '05/05/2026', validUntil: '30/04/2027' },
    afe: {
        number: '5064856',
        process: '25351.922127/2024-16',
        resolution: 'RE nº 276, de 24/01/2024',
        publication: '25/01/2024',
    },
    // Aguardando os números com o proprietário. Só aparecem no site quando preenchidos.
    sanitaryLicense: null,
    specialAuthorization: null,
};
