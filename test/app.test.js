const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const createApp = require('../src/app');
const { services, site } = require('../src/data/siteData');

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&#34;')
        .replace(/'/g, '&#39;');
}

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
    assert.match(html, /id="estimate-form"/);
    assert.match(html, /id="contact-form"/);
    assert.match(html, /<a href="#freelancing">Freelancing<\/a>/);
    assert.match(html, /<section class="section freelancing-section" id="freelancing">/);
    assert.match(html, new RegExp(site.phone.replace(/[+]/g, '\\+')));
    assert.match(html, /Custom service illustrations/);
    assert.match(html, /id="image-lightbox"/);
    assert.match(html, /data-lightbox-previous/);
    assert.match(html, /data-lightbox-next/);
    const freelancingSection = html.match(/<section class="section freelancing-section" id="freelancing">([\s\S]*?)<\/section>/);
    assert.ok(freelancingSection, 'Expected a Freelancing section');
    assert.match(freelancingSection[1], /Networking & Wi-Fi/);
    assert.match(freelancingSection[1], /Security & Protection/);
    assert.match(freelancingSection[1], /Windows & Linux/);
    assert.match(freelancingSection[1], /Troubleshooting & Support/);
    assert.doesNotMatch(freelancingSection[1], /₹|INR|price|pricing|cost/i);
    const cssAsset = html.match(/href="\/css\/site\.css\?v=([a-f0-9]{12})"/);
    const jsAsset = html.match(/src="\/js\/site\.js\?v=([a-f0-9]{12})"/);
    assert.ok(cssAsset, 'Expected a versioned stylesheet URL');
    assert.ok(jsAsset, 'Expected a versioned JavaScript URL');
    assert.equal(cssAsset[1], jsAsset[1], 'Expected matching asset versions');

    for (const service of services) {
        assert.ok(html.includes(escapeHtml(service.title)), `Expected service "${service.title}" in the page`);
        assert.ok(html.includes(`id="service-dialog-${service.id}"`), `Expected a details dialog for "${service.title}"`);
        for (const feature of service.features) {
            assert.ok(html.includes(escapeHtml(feature.title)), `Expected feature "${feature.title}" in the page`);
            if (feature.description) {
                assert.ok(html.includes(escapeHtml(feature.description)), `Expected details for "${feature.title}" in the page`);
            }
            for (const item of feature.items || []) {
                assert.ok(html.includes(escapeHtml(item)), `Expected item "${item}" in the page`);
            }
        }
        for (const image of service.images) {
            assert.ok(html.includes(`/images/${image.image}`), `Expected an image for "${service.title}"`);
            assert.ok(html.includes(escapeHtml(image.alt)), `Expected accessible image text for "${service.title}"`);
        }
    }

    assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//);

    const assets = [
        '/css/site.css',
        '/js/site.js',
        '/images/Logo.gif',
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

    const healthResponse = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(await healthResponse.json(), { status: 'ok' });

    const databaseResourcesResponse = await fetch(`${baseUrl}/api/admin/resources`);
    assert.equal(databaseResourcesResponse.status, 401);
    assert.deepEqual(await databaseResourcesResponse.json(), { error: 'Authentication required.' });

    const missingResponse = await fetch(`${baseUrl}/missing-page`);
    assert.equal(missingResponse.status, 404);
    assert.match(await missingResponse.text(), /ERROR \/ 404/);
});
