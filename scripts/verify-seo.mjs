import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { getBusinessStructuredData } from '../src/seo/businessSchema.js';
import { pageMetadata, privatePaths, SITE_URL } from '../src/seo/config.js';

// Run after npm run build: node scripts/verify-seo.mjs
for (const pathname of ['/', '/sobre', '/compras', '/farmacia-de-manipulacao-cabo-frio']) {
    const schema = getBusinessStructuredData(pathname);
    const pharmacy = schema['@graph'].find(item => item['@type'] === 'Pharmacy');
    assert.equal(pharmacy.legalName, 'MEDEIROS CORDEIRO FARMACIA LTDA');
    assert.equal(pharmacy.taxID, '50.380.346/0001-30');
    assert.equal(pharmacy.openingHoursSpecification[0].closes, '18:00');
    assert.equal(pharmacy.openingHoursSpecification[1].closes, '18:00');
    assert.equal(pharmacy.aggregateRating, undefined);
    assert.equal(pharmacy.hasCertification, undefined);
    assert.equal(pharmacy.currenciesAccepted, 'BRL');
    assert.ok(Array.isArray(pharmacy.areaServed) && pharmacy.areaServed.length > 0, 'areaServed present');
    if (pathname === '/' || pathname === '/compras') {
        const faq = schema['@graph'].find(item => item['@type'] === 'FAQPage');
        assert.ok(faq && faq.mainEntity.length >= 4, `${pathname}: FAQPage schema present`);
    }
    const filename = pathname === '/' ? 'index' : pathname.slice(1);
    const html = readFileSync(`dist/${filename}.html`, 'utf8');
    const scripts = [...html.matchAll(/<script id="graphene-pharmacy-schema" type="application\/ld\+json">(.*?)<\/script>/gs)];
    assert.equal(scripts.length, 1, `${pathname}: one structured data block`);
    assert.deepEqual(JSON.parse(scripts[0][1]), schema);
    assert.ok(html.includes(`href="${SITE_URL}${pathname}"`));
}

const llmsTxt = readFileSync('dist/llms.txt', 'utf8');
assert.ok(llmsTxt.includes('50.380.346/0001-30'), 'llms.txt has CNPJ');
assert.ok(llmsTxt.includes('/llms-full.txt'), 'llms.txt links llms-full.txt');
assert.ok(llmsTxt.includes('/feed.xml'), 'llms.txt links feed.xml');
assert.ok(!/18h30|18:30/.test(llmsTxt), 'llms.txt has no outdated hours');

assert.ok(readFileSync('dist/index.html', 'utf8').includes('href="/llms.txt"'), 'index.html links llms.txt');
assert.ok(JSON.parse(readFileSync('vercel.json', 'utf8')).rewrites.some(item => item.source === '/llms-full.txt'), 'llms-full.txt rewrite exists');

for (const pathname of privatePaths) assert.equal(getBusinessStructuredData(pathname), null);
for (const filename of ['private', 'product']) {
    assert.ok(!readFileSync(`dist/${filename}.html`, 'utf8').includes('graphene-pharmacy-schema'));
}
assert.ok(readFileSync('dist/private.html', 'utf8').includes('noindex, nofollow'));

const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8'));
const sitemap = readFileSync('public/sitemap.xml', 'utf8');
assert.equal(readFileSync('dist/sitemap.xml', 'utf8'), sitemap, 'deployed sitemap matches source');
for (const pathname of Object.keys(pageMetadata)) {
    assert.ok(sitemap.includes(`<loc>${SITE_URL}${pathname}</loc>`), `${pathname}: included in sitemap`);
    if (pathname === '/') continue;
    const rewrite = rewrites.find(item => item.source === pathname);
    assert.ok(rewrite, `${pathname}: deployment route exists`);
    assert.ok(existsSync(`dist${rewrite.destination}`), `${pathname}: deployment file exists`);
}
const { redirects } = JSON.parse(readFileSync('vercel.json', 'utf8'));
for (const pathname of ['/ativos', '/receita', '/prescritores']) {
    const published = Object.hasOwn(pageMetadata, pathname);
    assert.equal(rewrites.some(item => item.source === pathname), published, `${pathname}: route matches the page switch`);
    assert.equal(redirects.some(item => item.source === pathname), !published, `${pathname}: redirect matches the page switch`);
    assert.equal(sitemap.includes(`<loc>${SITE_URL}${pathname}</loc>`), published, `${pathname}: sitemap matches the page switch`);
    assert.equal(existsSync(`dist${pathname}.html`), published, `${pathname}: built page matches the page switch`);
}
console.log('SEO checks passed: identity, confirmed hours, JSON-LD, canonical URLs, sitemap, deployment routes and private-page isolation.');
