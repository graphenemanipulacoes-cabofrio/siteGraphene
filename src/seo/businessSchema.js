import { business } from '../data/business.js';
import { CITY_PAGE_H1, CITY_PAGE_PATH } from '../data/cityPage.js';
import { PAYMENT_METHODS_TEXT, PURCHASE_FAQS, SERVICE_AREAS, STORE_SUMMARY } from '../data/aiGuide.js';
import { SITE_URL, DEFAULT_IMAGE } from './config.js';

function faqNode(id) {
    return {
        '@type': 'FAQPage',
        '@id': id,
        inLanguage: 'pt-BR',
        mainEntity: PURCHASE_FAQS.map(item => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
            },
        })),
    };
}

export function getBusinessStructuredData(pathname) {
    if (pathname !== '/' && pathname !== '/sobre' && pathname !== '/compras' && pathname !== CITY_PAGE_PATH) return null;

    const pharmacyId = `${SITE_URL}/#pharmacy`;
    const pharmacy = {
        '@type': 'Pharmacy',
        '@id': pharmacyId,
        name: business.name,
        legalName: business.legalName,
        taxID: business.cnpj,
        description: STORE_SUMMARY,
        url: `${SITE_URL}/`,
        image: DEFAULT_IMAGE,
        logo: `${SITE_URL}/assets/logo.png`,
        telephone: business.telephone,
        currenciesAccepted: 'BRL',
        paymentAccepted: PAYMENT_METHODS_TEXT,
        address: {
            '@type': 'PostalAddress',
            streetAddress: business.address.street,
            addressLocality: business.address.city,
            addressRegion: business.address.region,
            addressCountry: business.address.country,
        },
        areaServed: [
            ...SERVICE_AREAS.map(name => ({
                '@type': 'City',
                name,
                containedInPlace: { '@type': 'State', name: 'Rio de Janeiro' },
            })),
            { '@type': 'Country', name: 'Brasil' },
        ],
        contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            telephone: business.telephone,
            availableLanguage: 'Portuguese',
            areaServed: 'BR',
            hoursAvailable: business.hours.specifications.map(hours => ({
                '@type': 'OpeningHoursSpecification', ...hours,
            })),
        },
        openingHoursSpecification: business.hours.specifications.map(hours => ({
            '@type': 'OpeningHoursSpecification', ...hours,
        })),
        sameAs: [business.instagram],
    };

    const graph = [pharmacy];
    if (pathname === '/') {
        graph.push({
            '@type': 'WebSite',
            '@id': `${SITE_URL}/#website`,
            url: `${SITE_URL}/`,
            name: business.name,
            inLanguage: 'pt-BR',
            publisher: { '@id': pharmacyId },
        }, faqNode(`${SITE_URL}/#faq`));
    }
    if (pathname === '/compras') {
        graph.push({
            '@type': 'WebPage',
            '@id': `${SITE_URL}/compras#webpage`,
            url: `${SITE_URL}/compras`,
            name: 'Compra, pagamento e entrega',
            inLanguage: 'pt-BR',
            about: { '@id': pharmacyId },
            breadcrumb: { '@id': `${SITE_URL}/compras#breadcrumb` },
        }, {
            '@type': 'BreadcrumbList',
            '@id': `${SITE_URL}/compras#breadcrumb`,
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE_URL}/` },
                { '@type': 'ListItem', position: 2, name: 'Compra, pagamento e entrega', item: `${SITE_URL}/compras` },
            ],
        }, faqNode(`${SITE_URL}/compras#faq`));
    }
    if (pathname === '/sobre') {
        graph.push({
            '@type': 'AboutPage',
            '@id': `${SITE_URL}/sobre#webpage`,
            url: `${SITE_URL}/sobre`,
            name: 'Sobre a Graphène',
            inLanguage: 'pt-BR',
            mainEntity: { '@id': pharmacyId },
            breadcrumb: { '@id': `${SITE_URL}/sobre#breadcrumb` },
        }, {
            '@type': 'BreadcrumbList',
            '@id': `${SITE_URL}/sobre#breadcrumb`,
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE_URL}/` },
                { '@type': 'ListItem', position: 2, name: 'Sobre a Graphène', item: `${SITE_URL}/sobre` },
            ],
        });
    }
    if (pathname === CITY_PAGE_PATH) {
        const url = `${SITE_URL}${CITY_PAGE_PATH}`;
        graph.push({
            '@type': 'WebPage',
            '@id': `${url}#webpage`,
            url,
            name: CITY_PAGE_H1,
            inLanguage: 'pt-BR',
            about: { '@id': pharmacyId },
            breadcrumb: { '@id': `${url}#breadcrumb` },
        }, {
            '@type': 'BreadcrumbList',
            '@id': `${url}#breadcrumb`,
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE_URL}/` },
                { '@type': 'ListItem', position: 2, name: CITY_PAGE_H1, item: url },
            ],
        });
    }
    // Regulatory document numbers are displayed with their dates on the site,
    // not represented as currently verified certifications or product approvals.
    return { '@context': 'https://schema.org', '@graph': graph };
}
