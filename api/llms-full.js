// /llms-full.txt: resumo da loja + catálogo ativo completo em Markdown para leitura por IAs.
// Se o banco estiver indisponível, entrega o resumo estático (llms.txt) sem erro.
import { renderLlmsFullTxt, renderLlmsTxt } from '../src/seo/llmsTxt.js';
import { readProducts } from './_catalog.js';

const HEADERS = { 'Content-Type': 'text/plain; charset=utf-8' };

export default {
    async fetch() {
        try {
            const products = await readProducts('select=*&order=display_order.asc.nullslast');
            return new Response(renderLlmsFullTxt(products), {
                headers: { ...HEADERS, 'Cache-Control': 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600' },
            });
        } catch (error) {
            console.error('llms_full_failed', error.message);
            return new Response(renderLlmsTxt(), {
                headers: { ...HEADERS, 'Cache-Control': 'public, max-age=0, s-maxage=60' },
            });
        }
    },
};
