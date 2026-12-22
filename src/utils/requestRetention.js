// Prazo dos orçamentos nas telas da equipe. A data (apagar_em) vem do banco: 6 meses depois do envio.
// Quem apaga é a função limpeza-orcamentos; "Virou pedido" guarda a solicitação e a receita.
const day = value => new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const SOON_DAYS = 30;

// Sem as datas (servidor ainda sem o prazo), a tela não mostra nada disso.
export const hasRetention = request => Boolean(request?.apagar_em);
export const becameOrder = request => Boolean(request?.virou_pedido_em);
export const deletesSoon = (request, now = Date.now()) => hasRetention(request) && !becameOrder(request)
    && new Date(request.apagar_em).getTime() <= now + SOON_DAYS * 86_400_000;

export const retentionText = request => becameOrder(request)
    ? `Virou pedido em ${day(request.virou_pedido_em)}. Fica guardado com a receita.`
    : `Se não virar pedido, será apagado com os arquivos em ${day(request.apagar_em)}.`;
