// Aviso de Privacidade (LGPD, Lei 13.709/2018). Usado na página /privacidade e no HTML para quem abre sem JavaScript.
// Mudou o que o site coleta, um fornecedor ou um prazo? Atualize aqui e mude PRIVACY_DATE.
// Prazo dos registros de manipulação: RDC Anvisa 67/2007, Anexo I, item 15.5.7.
import { business } from './business.js';

export const PRIVACY_DATE = '22/12/2026';
export const PRIVACY_DATE_TEXT = '22 de dezembro de 2026';

// Autorização marcada em /receita. A data e a versão do aviso seguem junto com a solicitação, como comprovante.
export const HEALTH_CONSENT_TEXT = 'Autorizo a Graphène a usar os dados de saúde deste envio somente para analisar a solicitação, fazer o orçamento e, se eu aprovar, preparar a fórmula. Se a receita for de outra pessoa, tenho autorização dela ou sou responsável legal.';
export const healthConsentRecord = (date = new Date()) => `[LGPD: uso dos dados de saúde autorizado pelo cliente em ${date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}, aviso de ${PRIVACY_DATE}]`;

const { address } = business;

export const PRIVACY_SECTIONS = [
    {
        title: 'Quem é responsável pelos seus dados',
        paragraphs: [
            `${business.legalName}, CNPJ ${business.cnpj}, nome comercial ${business.name}, com loja na ${address.street}, ${address.neighborhood}, ${address.city}/${address.region}.`,
            'Quem responde pelos assuntos de privacidade é Rodrigo Medeiros, pelo WhatsApp oficial, (22) 99936-1256. Comece a mensagem com “Privacidade” para facilitar o atendimento.',
        ],
    },
    {
        title: 'Quais dados usamos e para quê',
        items: [
            ['Conta', 'nome, e-mail e senha protegida, para criar e acessar a conta. Quem entra com o Google compartilha nome e e-mail. Base legal: execução do contrato.'],
            ['Compras', 'itens, cupom, nome de quem recebe, CPF, celular, endereço e situação do pagamento, para cobrar, emitir a nota, preparar, entregar e cancelar pedidos. Base legal: execução do contrato e obrigação legal.'],
            ['Orçamento e receita', 'nome, WhatsApp, observações e arquivos enviados, para análise da equipe farmacêutica, orçamento e preparo. Base legal: sua autorização no envio, tutela da saúde e obrigação legal da farmácia.'],
            ['Atendimento', 'mensagens que você envia e registro do contato, para responder e resolver o seu pedido. Base legal: execução do contrato e legítimo interesse em atender bem.'],
            ['Parceiros', 'nome, CPF ou CNPJ, WhatsApp, chave Pix, canal e foto opcional, para analisar a candidatura e pagar comissões. Nome e foto podem aparecer na página do cupom. Base legal: execução do contrato.'],
            ['Segurança', 'endereço de conexão (IP) e registros de acesso, para limitar abusos e proteger as contas. Base legal: legítimo interesse e prevenção à fraude.'],
        ],
    },
    {
        title: 'Dados de saúde',
        paragraphs: [
            'Receitas e informações sobre tratamentos são dados sensíveis e têm proteção maior na lei. Eles servem para analisar, orçar e preparar o que você pediu. Não usamos esses dados em publicidade.',
            'Você pode retirar a autorização quando quiser. Sem ela, não conseguimos analisar a receita pelo site. O que a farmácia já preparou precisa continuar registrado pelo prazo da norma sanitária.',
            'Dados de crianças e adolescentes devem ser enviados pelos pais ou pelo responsável legal.',
        ],
    },
    {
        title: 'Contato depois da compra e ofertas',
        paragraphs: [
            'Podemos usar seu contato, os pedidos e o carrinho da conta para acompanhar a entrega, tirar dúvidas e organizar o retorno da equipe. As receitas ficam fora desse acompanhamento. Para não receber esse contato, avise pelo WhatsApp e registramos a sua escolha.',
            'Ofertas e promoções dependem de uma autorização separada, que você pode cancelar a qualquer momento.',
        ],
    },
    {
        title: 'Com quem os dados são compartilhados',
        paragraphs: ['Cada fornecedor recebe só o que precisa para a sua parte do serviço:'],
        items: [
            ['Supabase', 'contas, banco de dados e arquivos. O banco de dados fica em São Paulo.'],
            ['Mercado Pago', 'pagamento por Pix e cartão. Os dados do cartão são tratados pelo Mercado Pago. A Graphène não guarda o número nem o código de segurança.'],
            ['Vercel', 'hospedagem das páginas do site.'],
            ['Resend', 'envio do e-mail de confirmação do pedido, quando usado.'],
            ['GitHub', 'cópia de segurança do banco de dados, criptografada.'],
            ['Google', 'login com Google, se você escolher, além do mapa e das fontes de texto do site.'],
            ['ViaCEP', 'recebe apenas o CEP, para preencher o endereço.'],
            ['WhatsApp', 'conversas que você inicia por esse canal, seguindo também as regras do próprio aplicativo.'],
            ['Correios e entregadores', 'nome, endereço e telefone, para entregar o pedido.'],
        ],
        after: [
            'Parceiros veem as vendas feitas com o próprio cupom, sem nome, contato ou endereço de quem comprou. Também podemos entregar dados a autoridades quando a lei exigir.',
            'Alguns desses fornecedores são empresas estrangeiras e podem tratar dados fora do Brasil. Nesses casos, usamos o serviço apenas para as finalidades deste aviso.',
        ],
    },
    {
        title: 'Por quanto tempo guardamos',
        items: [
            ['Conta', 'enquanto ela existir. Você pode pedir a exclusão a qualquer momento.'],
            ['Pedidos, pagamentos e notas', 'pelos prazos das leis fiscais e de defesa do consumidor, em regra 5 anos.'],
            ['Receitas e registros de fórmulas preparadas', 'pelo prazo da norma da Anvisa: 6 meses depois do vencimento do produto, ou 2 anos quando houver substância de controle especial.'],
            ['Orçamentos que não viraram pedido', 'pelo tempo necessário para o atendimento. Você pode pedir a exclusão antes.'],
            ['Dados de parceiros', 'durante a parceria e, depois, pelos prazos fiscais dos repasses.'],
            ['Cópias de segurança', '30 dias. Um dado excluído do site sai das cópias ao fim desse prazo.'],
        ],
    },
    {
        title: 'Seus direitos',
        paragraphs: ['Pela Lei Geral de Proteção de Dados (Lei 13.709/2018, artigo 18), você pode pedir, sem custo:'],
        items: [
            ['Confirmação e acesso', 'saber se temos dados seus e receber uma cópia.'],
            ['Correção', 'de dados incompletos, errados ou desatualizados.'],
            ['Anonimização, bloqueio ou eliminação', 'de dados desnecessários, excessivos ou usados fora da lei.'],
            ['Portabilidade', 'para outro fornecedor, conforme as regras da ANPD.'],
            ['Exclusão', 'dos dados usados com a sua autorização, salvo os que a lei manda guardar.'],
            ['Informação', 'com quem compartilhamos e o que acontece se você não autorizar um uso.'],
            ['Revogação e oposição', 'retirar uma autorização ou contestar um uso em desacordo com a lei.'],
        ],
        after: [
            'Informe o e-mail da conta ou o número do pedido. Podemos confirmar sua identidade antes de responder, para não entregar seus dados a outra pessoa. A declaração completa sobre os seus dados é enviada em até 15 dias.',
            'Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD), em gov.br/anpd.',
        ],
    },
    {
        title: 'Como protegemos',
        paragraphs: [
            'O site usa conexão criptografada. As receitas enviadas pelo site ficam em área privada, abertas só pela equipe autorizada por links que vencem em 5 minutos. As ações da administração sobre pedidos e solicitações ficam registradas.',
            'Se acontecer um incidente que possa causar risco ou dano relevante, avisaremos a ANPD e as pessoas afetadas.',
        ],
    },
    {
        title: 'Cookies e armazenamento do navegador',
        paragraphs: [
            'O site guarda no seu navegador apenas o necessário para funcionar: sessão, carrinho, cupom, CEP e andamento do pagamento. Não usamos ferramentas de análise de audiência nem pixels de publicidade. Se isso mudar, você poderá escolher antes de qualquer ativação.',
        ],
    },
    {
        title: 'Mudanças neste aviso',
        paragraphs: ['Quando o aviso mudar, a data no início da página também muda. Mudanças importantes no uso dos dados serão destacadas no site.'],
    },
];
