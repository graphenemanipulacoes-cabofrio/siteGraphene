import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pageMetadata, privatePaths, productMetadata, SITE_URL } from '../src/seo/config.js';
import { getBusinessStructuredData } from '../src/seo/businessSchema.js';
import { pageBody, renderPage } from '../src/seo/staticHtml.js';
import { renderLlmsTxt } from '../src/seo/llmsTxt.js';

const dist = resolve('dist');
const shell = readFileSync(resolve(dist, 'index.html'), 'utf8');

const HOME_HERO_PRELOAD = '<link rel="preload" as="image" href="/assets/hero/pessoas/entrega-520.webp" imagesrcset="/assets/hero/pessoas/entrega-520.webp 520w, /assets/hero/pessoas/entrega-900.webp 900w" imagesizes="(max-width: 760px) 80vw, 460px" fetchpriority="high" />';

function publicPage(pathname) {
  const structuredData = getBusinessStructuredData(pathname);
  return renderPage(shell, {
    ...pageMetadata[pathname],
    canonical: `${SITE_URL}${pathname}`,
    structuredData: structuredData ? [{ id: 'graphene-pharmacy-schema', data: structuredData }] : [],
    headTags: pathname === '/' ? [HOME_HERO_PRELOAD] : [],
    body: pageBody(pathname),
  });
}

writeFileSync(resolve(dist, 'index.html'), publicPage('/'));

for (const path of Object.keys(pageMetadata)) {
  if (path === '/') continue;
  writeFileSync(resolve(dist, `${path.slice(1)}.html`), publicPage(path));
}

writeFileSync(resolve(dist, 'private.html'), renderPage(shell, {
  title: 'Área de acesso | Graphène',
  description: 'Acesse sua área na Graphène.',
  robots: 'noindex, nofollow',
}));

// Base da função api/produto.js, que preenche os dados de cada produto.
writeFileSync(resolve(dist, 'product.html'), renderPage(shell, { ...productMetadata, body: pageBody('/produto') }));

// Guia resumido para assistentes e agentes de IA (/llms.txt).
writeFileSync(resolve(dist, 'llms.txt'), renderLlmsTxt(), 'utf8');

console.log(`Generated ${Object.keys(pageMetadata).length - 1} public SEO pages, ${privatePaths.length} private routes, llms.txt and a product shell.`);
