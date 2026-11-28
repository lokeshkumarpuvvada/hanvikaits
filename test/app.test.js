const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const createApp = require('../src/app');
const { gallery, services, site } = require('../src/data/siteData');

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

    const homeResponse = await fetch(baseUrl);
    assert.equal(homeResponse.status, 200);
    assert.match(homeResponse.headers.get('content-type'), /text\/html/);
    assert.match(homeResponse.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(homeResponse.headers.get('x-content-type-options'), /nosniff/);

    const html = await homeResponse.text();
    assert.match(html, /Complete Networking/);
    assert.match(html, /id="estimate-form"/);
    assert.match(html, /id="contact-form"/);
    assert.match(html, new RegExp(site.phone.replace(/[+]/g, '\\+')));

    for (const service of services) {
        assert.ok(html.includes(escapeHtml(service.title)), `Expected service "${service.title}" in the page`);
        for (const feature of service.features) {
            assert.ok(html.includes(escapeHtml(feature.title)), `Expected feature "${feature.title}" in the page`);
            if (feature.description) {
                assert.ok(html.includes(escapeHtml(feature.description)), `Expected details for "${feature.title}" in the page`);
            }
            for (const item of feature.items || []) {
                assert.ok(html.includes(escapeHtml(item)), `Expected item "${item}" in the page`);
            }
        }
    }

    assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//);

    for (const image of gallery) {
        assert.ok(html.includes(`/images/${image.image}`), `Expected gallery image "${image.image}" in the page`);
    }

    const assets = [
        '/css/site.css',
        '/js/site.js',
        '/images/Logo.gif',
        '/robots.txt',
        '/sitemap.xml',
        '/BingSiteAuth.xml',
        '/google45747fe6133412e8.html',
        ...gallery.map((image) => `/images/${image.image}`),
    ];
    const assetResponses = await Promise.all(assets.map((asset) => fetch(`${baseUrl}${asset}`)));
    assetResponses.forEach((response, index) => {
        assert.equal(response.status, 200, `Expected ${assets[index]} to be served`);
    });

    const healthResponse = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(await healthResponse.json(), { status: 'ok' });

    const missingResponse = await fetch(`${baseUrl}/missing-page`);
    assert.equal(missingResponse.status, 404);
    assert.match(await missingResponse.text(), /ERROR \/ 404/);
});
