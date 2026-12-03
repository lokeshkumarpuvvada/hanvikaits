const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const ejs = require('ejs');
const { sanitizePage } = require('../src/admin/pages');

test('standalone custom pages render their own header and footer shell', async () => {
    const page = sanitizePage({
        title: 'Client landing',
        slug: 'client-landing',
        navLabel: '',
        pageType: 'standalone',
        layout: {
            headerTemplate: 'navigation',
            footerTemplate: 'links',
            brandName: 'Client Studio',
        },
        status: 'published',
        blocks: [
            { type: 'heading', level: 2, text: 'Overview' },
            { type: 'paragraph', text: 'Page-specific content.' },
        ],
    });
    page.headingIds = { 0: 'section-1-overview' };
    page.navigationLinks = [{ id: 'section-1-overview', label: 'Overview' }];

    const html = await ejs.renderFile(path.join(__dirname, '..', 'views', 'page.ejs'), {
        site: {
            name: 'Hanvika IT Solutions',
            description: 'Standalone page',
            baseUrl: 'https://example.test',
        },
        page,
        pageTitle: 'Client landing | Client Studio',
        assetsVersion: 'test',
        canonicalUrl: 'https://example.test/pages/client-landing',
        currentYear: 2026,
        pages: [],
        navigationServices: [],
        homeSectionVisibility: {},
        homeSectionOrder: [],
        footerServices: [],
        currentSection: null,
    });

    assert.match(html, /class="page-site-header page-site-header--navigation"/);
    assert.match(html, /<strong>Client Studio<\/strong>/);
    assert.match(html, /class="page-site-footer page-site-footer--links"/);
    assert.match(html, /href="#section-1-overview"/);
    assert.match(html, /id="section-1-overview"/);
    assert.doesNotMatch(html, /class="site-header"/);
    assert.doesNotMatch(html, /HANVIKA IT SOLUTIONS/);
});
