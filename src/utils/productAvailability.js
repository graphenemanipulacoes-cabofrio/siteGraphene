// Controle de produtos temporariamente esgotados (visíveis no catálogo, mas sem venda).
// Prioridade: o campo options.out_of_stock no banco (quando boolean) sempre vence.
// O registro local abaixo cobre o intervalo até a alteração ser gravada diretamente no banco
// (o navegador compartilhado está em outra conta do Supabase no momento).
export const DEFAULT_OUT_OF_STOCK_REASON = 'Estoque esgotado devido à alta demanda.';

const TEMPORARILY_OUT_OF_STOCK = {
    15: {
        matchName: /^creatina monohidratada$/i,
        reason: DEFAULT_OUT_OF_STOCK_REASON,
        placeInMiddle: true,
    },
};

export function productOutOfStock(product) {
    if (!product || typeof product !== 'object') {
        return { outOfStock: false, reason: '', placeInMiddle: false };
    }
    const raw = product.options && typeof product.options === 'object' ? product.options : {};
    if (raw.out_of_stock === false) {
        return { outOfStock: false, reason: '', placeInMiddle: false };
    }
    if (raw.out_of_stock === true) {
        const custom = typeof raw.out_of_stock_reason === 'string' ? raw.out_of_stock_reason.trim() : '';
        return {
            outOfStock: true,
            reason: custom || DEFAULT_OUT_OF_STOCK_REASON,
            placeInMiddle: raw.place_in_middle === true,
        };
    }
    const fallback = TEMPORARILY_OUT_OF_STOCK[String(product.id)];
    if (fallback && fallback.matchName.test(String(product.name || '').trim())) {
        return {
            outOfStock: true,
            reason: fallback.reason,
            placeInMiddle: fallback.placeInMiddle === true,
        };
    }
    return { outOfStock: false, reason: '', placeInMiddle: false };
}

export const isOutOfStock = product => productOutOfStock(product).outOfStock;

export const outOfStockReason = product => productOutOfStock(product).reason;

// Reposiciona itens marcados com placeInMiddle no meio do catálogo, preservando a ordem dos demais.
export function orderCatalogProducts(products) {
    const list = Array.isArray(products) ? products : [];
    const middle = [];
    const regular = [];
    for (const item of list) {
        if (productOutOfStock(item).placeInMiddle) middle.push(item);
        else regular.push(item);
    }
    if (!middle.length) return regular;
    const pivot = Math.floor(regular.length / 2);
    return [...regular.slice(0, pivot), ...middle, ...regular.slice(pivot)];
}
