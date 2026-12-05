const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const test = require('node:test');
const ejs = require('ejs');
const createApp = require('../src/app');
const siteData = require('../src/data/siteData');
const { services, site } = require('../src/data/siteData');

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&#34;')
        .replace(/'/g, '&#39;');
}

test('public custom pages escape authored text instead of rendering HTML', async () => {
    const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'page.ejs'), {
        site: siteData.site,
        services: siteData.services,
        navigationServices: siteData.services,
        footerServices: siteData.services,
        homeSectionVisibility: siteData.homeSectionVisibility,
        homeSectionOrder: siteData.homeSectionOrder,
        currentSection: null,
        pages: [],
        isCustomPage: true,
        page: {
            title: '<script>alert(1)</script>',
            slug: 'safe-page',
            blocks: [{ type: 'paragraph', text: '<img src=x onerror=alert(1)>' }],
        },
        canonicalUrl: `${siteData.site.baseUrl}/pages/safe-page`,
        pageTitle: 'Safe page',
        currentYear: 2026,
        assetsVersion: 'test-version',
    });

    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(html, /<img src=x onerror=/);
});

test('homepage section visibility removes hidden service content from the public page', async () => {
    const visibility = { ...siteData.homeSectionVisibility, services: false };
    const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'home.ejs'), {
        ...siteData,
        homeSectionVisibility: visibility,
        navigationServices: [],
        footerServices: [],
        homeSectionOrder: siteData.homeSectionOrder,
        pages: [],
        showSection: 'home',
        currentSection: 'home',
        isCustomPage: false,
        canonicalUrl: `${siteData.site.baseUrl}/`,
        pageTitle: 'Hanvika',
        currentYear: 2026,
        assetsVersion: 'test-version',
    });

    assert.doesNotMatch(html, /data-home-section="services"/);
    assert.doesNotMatch(html, /id="service-dialog-/);
    assert.doesNotMatch(html, /Firewall &amp; Cyber Security/);
    assert.doesNotMatch(html, /data-home-section="contact"/);
    assert.match(html, /href="\/contact"/);
    assert.doesNotMatch(html, /href="\/services"/);
});

test('renders the website, serves public assets, and exposes health and 404 routes', async (t) => {
    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections();
    }));

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const previousAdminOrigin = process.env.ADMIN_ORIGIN;
    process.env.ADMIN_ORIGIN = baseUrl;
    t.after(() => {
        if (previousAdminOrigin === undefined) delete process.env.ADMIN_ORIGIN;
        else process.env.ADMIN_ORIGIN = previousAdminOrigin;
    });

    const homeResponse = await fetch(baseUrl);
    assert.equal(homeResponse.status, 200);
    assert.match(homeResponse.headers.get('content-type'), /text\/html/);
    assert.match(homeResponse.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(homeResponse.headers.get('x-content-type-options'), /nosniff/);

    const html = await homeResponse.text();
    assert.match(html, /Complete Networking/);
    assert.match(html, /<a href="\/services">Services<\/a>/);
    assert.match(html, /<a href="\/freelancing">Freelancing<\/a>/);
    assert.match(html, /<a href="\/estimator">Cost estimator<\/a>/);
    assert.match(html, /<a href="\/contact">Contact<\/a>/);
    assert.match(html, /<a href="\/about">About<\/a>/);
    assert.match(html, /<a href="\/solutions">Solutions<\/a>/);
    assert.match(html, /<a href="\/faq">FAQs<\/a>/);
    assert.match(html, /Make your office systems work/);
    assert.match(html, /Start with the problem/);
    assert.doesNotMatch(html, /id="estimate-form"/);
    assert.doesNotMatch(html, /id="contact-form"/);
    assert.doesNotMatch(html, /data-home-section="services"/);
    assert.match(html, new RegExp(site.phone.replace(/[+]/g, '\\+')));
    assert.match(html, /href="\/site-theme\.css"/);
    assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
    assert.match(html, /rel="apple-touch-icon" href="\/images\/icon-192\.png"/);
    const cssAsset = html.match(/href="\/css\/site\.css\?v=([a-f0-9]{12})"/);
    const jsAsset = html.match(/src="\/js\/site\.js\?v=([a-f0-9]{12})"/);
    assert.ok(cssAsset, 'Expected a versioned stylesheet URL');
    assert.ok(jsAsset, 'Expected a versioned JavaScript URL');
    assert.equal(cssAsset[1], jsAsset[1], 'Expected matching asset versions');

    const servicesResponse = await fetch(`${baseUrl}/services`);
    assert.equal(servicesResponse.status, 200);
    const servicesHtml = await servicesResponse.text();
    assert.match(servicesHtml, /<title>Services \| Hanvika IT Solutions<\/title>/);
    assert.match(servicesHtml, /href="https:\/\/hanvikaits\.onrender\.com\/services"/);
    assert.match(servicesHtml, /<a href="\/services" aria-current="page">Services<\/a>/);
    assert.match(servicesHtml, /id="image-lightbox"/);
    assert.match(servicesHtml, /data-lightbox-previous/);
    assert.match(servicesHtml, /data-lightbox-next/);
    assert.match(servicesHtml, /\/contact\?service=/);

    for (const service of services) {
        assert.ok(servicesHtml.includes(escapeHtml(service.title)), `Expected service "${service.title}" on the Services page`);
        assert.ok(servicesHtml.includes(`id="service-dialog-${service.id}"`), `Expected a details dialog for "${service.title}"`);
        for (const feature of service.features) {
            assert.ok(servicesHtml.includes(escapeHtml(feature.title)), `Expected feature "${feature.title}" on the Services page`);
            if (feature.description) {
                assert.ok(servicesHtml.includes(escapeHtml(feature.description)), `Expected details for "${feature.title}" on the Services page`);
            }
            for (const item of feature.items || []) {
                assert.ok(servicesHtml.includes(escapeHtml(item)), `Expected item "${item}" on the Services page`);
            }
        }
        for (const image of service.images) {
            assert.ok(servicesHtml.includes(`/images/${image.image}`), `Expected an image for "${service.title}"`);
            assert.ok(servicesHtml.includes(escapeHtml(image.alt)), `Expected accessible image text for "${service.title}"`);
        }
    }
    assert.doesNotMatch(servicesHtml, /id="estimate-form"|id="contact-form"|data-home-section="freelancing"/);

    const freelancingResponse = await fetch(`${baseUrl}/freelancing`);
    assert.equal(freelancingResponse.status, 200);
    const freelancingHtml = await freelancingResponse.text();
    assert.match(freelancingHtml, /<title>Freelancing \| Hanvika IT Solutions<\/title>/);
    assert.match(freelancingHtml, /href="https:\/\/hanvikaits\.onrender\.com\/freelancing"/);
    assert.match(freelancingHtml, /data-home-section="freelancing"/);
    assert.match(freelancingHtml, /Networking &amp; Wi-Fi/);
    assert.match(freelancingHtml, /Security &amp; Protection/);
    assert.match(freelancingHtml, /Windows &amp; Linux/);
    assert.match(freelancingHtml, /Troubleshooting &amp; Support/);
    const freelancingSection = freelancingHtml.match(/<section class="section freelancing-section" id="freelancing" data-home-section="freelancing">([\s\S]*?)<\/section>/);
    assert.ok(freelancingSection, 'Expected a Freelancing section');
    assert.doesNotMatch(freelancingSection[1], /₹|INR|price|pricing|cost/i);
    assert.doesNotMatch(freelancingHtml, /id="estimate-form"|id="contact-form"/);

    const estimatorResponse = await fetch(`${baseUrl}/estimator`);
    assert.equal(estimatorResponse.status, 200);
    const estimatorHtml = await estimatorResponse.text();
    assert.match(estimatorHtml, /<title>Cost Estimator \| Hanvika IT Solutions<\/title>/);
    assert.match(estimatorHtml, /href="https:\/\/hanvikaits\.onrender\.com\/estimator"/);
    assert.match(estimatorHtml, /id="estimate-form"/);
    assert.doesNotMatch(estimatorHtml, /id="contact-form"|data-home-section="services"/);

    const contactResponse = await fetch(`${baseUrl}/contact?service=Cyber%20Security`);
    assert.equal(contactResponse.status, 200);
    const contactHtml = await contactResponse.text();
    assert.match(contactHtml, /<title>Contact \| Hanvika IT Solutions<\/title>/);
    assert.match(contactHtml, /href="https:\/\/hanvikaits\.onrender\.com\/contact"/);
    assert.match(contactHtml, /id="contact-form"/);
    assert.doesNotMatch(contactHtml, /id="estimate-form"|data-home-section="services"/);

    const aboutResponse = await fetch(`${baseUrl}/about`);
    assert.equal(aboutResponse.status, 200);
    const aboutHtml = await aboutResponse.text();
    assert.match(aboutHtml, /<title>Practical IT support for the way your business works\. \| Hanvika IT Solutions<\/title>/);
    assert.match(aboutHtml, /Start with the work, then choose the technology/);
    assert.match(aboutHtml, /href="https:\/\/hanvikaits\.onrender\.com\/about"/);
    assert.match(aboutHtml, /aria-current="page">About<\/a>/);

    const solutionsResponse = await fetch(`${baseUrl}/solutions`);
    assert.equal(solutionsResponse.status, 200);
    const solutionsHtml = await solutionsResponse.text();
    assert.match(solutionsHtml, /<title>Build a reliable IT setup around your workplace\. \| Hanvika IT Solutions<\/title>/);
    assert.match(solutionsHtml, /Teams across locations/);
    assert.match(solutionsHtml, /not claims about completed client projects/);

    const faqResponse = await fetch(`${baseUrl}/faq`);
    assert.equal(faqResponse.status, 200);
    const faqHtml = await faqResponse.text();
    assert.match(faqHtml, /<title>Answers before you plan your next IT setup\. \| Hanvika IT Solutions<\/title>/);
    assert.match(faqHtml, /Is the online cost estimate a final quote\?/);
    assert.match(faqHtml, /Do you decide whether a product warranty claim is approved\?/);

    assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//);

    const assets = [
        '/favicon.ico',
        '/css/site.css',
        '/js/site.js',
        '/images/Logo.gif',
        '/images/icon-192.png',
        '/images/icon-512.png',
        '/manifest.webmanifest',
        '/sw.js',
        '/robots.txt',
        '/sitemap.xml',
        '/BingSiteAuth.xml',
        '/google45747fe6133412e8.html',
        ...new Set(services.flatMap((service) => service.images.map((image) => `/images/${image.image}`))),
    ];
    const assetResponses = await Promise.all(assets.map((asset) => fetch(`${baseUrl}${asset}`)));
    assetResponses.forEach((response, index) => {
        assert.equal(response.status, 200, `Expected ${assets[index]} to be served`);
    });
    assert.match(assetResponses[0].headers.get('content-type'), /image\/gif/);

    const manifestResponse = await fetch(`${baseUrl}/manifest.webmanifest`);
    const manifest = await manifestResponse.json();
    assert.equal(manifestResponse.status, 200);
    assert.equal(manifest.name, siteData.site.name);
    assert.equal(manifest.start_url, '/');
    assert.deepEqual(manifest.icons.map((icon) => icon.sizes), ['192x192', '512x512']);

    const serviceWorkerResponse = await fetch(`${baseUrl}/sw.js`);
    const serviceWorker = await serviceWorkerResponse.text();
    assert.equal(serviceWorkerResponse.status, 200);
    assert.match(serviceWorker, /addEventListener\('fetch'/);
    const siteScript = await (await fetch(`${baseUrl}/js/site.js`)).text();
    assert.match(siteScript, /serviceWorker\.register\('\/sw\.js'\)/);

    const healthResponse = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(await healthResponse.json(), { status: 'ok' });

    const themeResponse = await fetch(`${baseUrl}/site-theme.css`);
    assert.equal(themeResponse.status, 200);
    assert.match(themeResponse.headers.get('content-type'), /text\/css/);
    const themeCss = await themeResponse.text();
    assert.match(themeCss, /--bg:#090718/);
    assert.match(themeCss, /--panel:#11102a/);
    assert.match(themeCss, /--text:#f3f2ff/);
    assert.match(themeCss, /--font-body:Inter, ui-sans-serif/);
    assert.match(themeCss, /--font-display:Inter, ui-sans-serif/);
    assert.match(themeCss, /--cyan:#4de3e5/);
    assert.match(themeCss, /--blue:#4de3e5/);
    assert.match(themeCss, /\[data-home-section="home"\]\{order:0\}/);

    const missingSectionResponse = await fetch(`${baseUrl}/missing-section`);
    assert.equal(missingSectionResponse.status, 404);
    assert.match(await missingSectionResponse.text(), /ERROR \/ 404/);

    const missingPageResponse = await fetch(`${baseUrl}/pages/not-created`);
    assert.equal(missingPageResponse.status, 404);
    assert.match(await missingPageResponse.text(), /ERROR \/ 404/);

    const databaseResourcesResponse = await fetch(`${baseUrl}/api/admin/resources`);
    assert.equal(databaseResourcesResponse.status, 401);
    assert.deepEqual(await databaseResourcesResponse.json(), { error: 'Authentication required.' });

    const pageManagementResponse = await fetch(`${baseUrl}/api/admin/pages`);
    assert.equal(pageManagementResponse.status, 401);
    assert.deepEqual(await pageManagementResponse.json(), { error: 'Authentication required.' });

    const workflowManagementResponse = await fetch(`${baseUrl}/api/admin/workflows`);
    assert.equal(workflowManagementResponse.status, 401);
    assert.deepEqual(await workflowManagementResponse.json(), { error: 'Authentication required.' });

    const missingResponse = await fetch(`${baseUrl}/missing-page`);
    assert.equal(missingResponse.status, 404);
    assert.match(await missingResponse.text(), /ERROR \/ 404/);
});
