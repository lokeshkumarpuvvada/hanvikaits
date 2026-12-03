const assert = require('node:assert/strict');
const test = require('node:test');
const {
    createPageFromReference,
    parseReferenceHtml,
    readPublicReference,
} = require('../src/admin/page-import');

const publicLookup = async () => [{ address: '1.1.1.1', family: 4 }];

test('reference parser reads titles and headings without script or body copy', () => {
    const metadata = parseReferenceHtml(`
        <html><head><title>Managed &amp; Secure</title>
        <script><h2>Injected script heading</h2></script></head>
        <body><h1>Managed &amp; Secure</h1><h2>Network Setup</h2>
        <p>Source paragraph that must not be copied.</p></body></html>
    `);

    assert.deepEqual(metadata, {
        title: 'Managed & Secure',
        headings: ['Network Setup'],
    });
});

test('reference import creates an original published page from supplied details', async () => {
    const sourceHtml = `
        <title>Original source title</title>
        <h1>Original source title</h1>
        <h2>Network Setup</h2>
        <h2>Ongoing Support</h2>
        <p>Do not copy this copyrighted source paragraph.</p>
        <script>Do not import script text.</script>
    `;
    const result = await createPageFromReference({
        sourceUrl: 'https://source.example.com/service',
        title: 'Hanvika Network Support',
        slug: 'network-support',
        subdomain: 'support',
        navLabel: 'Support',
        pageType: 'standalone',
        layout: {
            headerTemplate: 'navigation',
            footerTemplate: 'links',
            brandName: 'Support Team',
        },
    }, {
        lookup: publicLookup,
        requester: async () => ({
            statusCode: 200,
            contentType: 'text/html',
            body: sourceHtml,
        }),
    });

    assert.equal(result.sourceHostname, 'source.example.com');
    assert.equal(result.page.title, 'Hanvika Network Support');
    assert.equal(result.page.slug, 'network-support');
    assert.equal(result.page.subdomain, 'support');
    assert.equal(result.page.navLabel, 'Support');
    assert.equal(result.page.pageType, 'standalone');
    assert.equal(result.page.layout.brandName, 'Support Team');
    assert.equal(result.page.status, 'published');
    const pageText = result.page.blocks.map((block) => block.text || block.items?.join(' ') || '').join(' ');
    assert.match(pageText, /Network Setup/);
    assert.match(pageText, /Ongoing Support/);
    assert.doesNotMatch(pageText, /copyrighted source paragraph|script text/i);
    assert.equal(result.page.blocks.some((block) => block.type === 'link' && block.url === '/#contact'), false);
});

test('reference import rejects DNS results that include private addresses', async () => {
    let requested = false;
    await assert.rejects(readPublicReference('https://source.example.com/', {
        lookup: async () => [
            { address: '1.1.1.1', family: 4 },
            { address: '10.0.0.5', family: 4 },
        ],
        requester: async () => {
            requested = true;
            return { statusCode: 200, contentType: 'text/html', body: '<title>Source</title>' };
        },
    }), /only to public IP addresses/i);
    assert.equal(requested, false);
});

test('reference import rejects redirects, non-HTML pages, and oversized documents', async () => {
    const options = {
        lookup: publicLookup,
        requester: async () => ({ statusCode: 302, contentType: 'text/html', body: '' }),
    };
    await assert.rejects(readPublicReference('https://source.example.com/', options), /redirected/i);

    await assert.rejects(readPublicReference('https://source.example.com/', {
        lookup: publicLookup,
        requester: async () => ({ statusCode: 200, contentType: 'application/pdf', body: '%PDF' }),
    }), /HTML page/i);

    await assert.rejects(readPublicReference('https://source.example.com/', {
        lookup: publicLookup,
        requester: async () => ({
            statusCode: 200,
            contentType: 'text/html',
            body: 'x'.repeat(1_000_001),
        }),
    }), /larger than 1 MB/i);
});

test('reference import rejects non-standard ports and malformed field values', async () => {
    await assert.rejects(readPublicReference('https://source.example.com:8443/'), /standard HTTP or HTTPS port/i);
    await assert.rejects(createPageFromReference({
        sourceUrl: 'https://source.example.com/',
        pageType: '',
    }), /Choose whether this page belongs/i);
    await assert.rejects(createPageFromReference({
        sourceUrl: 'https://source.example.com/',
        title: 42,
    }), /Page title must be text/i);
});
