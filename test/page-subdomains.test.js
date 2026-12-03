const assert = require('node:assert/strict');
const test = require('node:test');

test('template subdomains include a title and avoid existing labels', async () => {
    const { suggestPageSubdomain } = await import('../admin/app/page-subdomains.mjs');

    assert.equal(suggestPageSubdomain('service', 'Network Support', []), 'service-page-network-support');
    assert.equal(suggestPageSubdomain('faq', '', []), 'faq-page');
    assert.equal(suggestPageSubdomain('service', 'Network Support', [
        { id: 'existing', subdomain: 'service-page-network-support' },
    ]), 'service-page-network-support-2');
});

test('template subdomains stay within DNS label length and ignore the current page', async () => {
    const { suggestPageSubdomain } = await import('../admin/app/page-subdomains.mjs');
    const existing = { id: 'current-page', subdomain: 'landing-page-existing-title' };

    assert.equal(
        suggestPageSubdomain('landing', 'Existing title', [existing], existing.id),
        existing.subdomain,
    );
    assert.ok(suggestPageSubdomain('landing', 'A'.repeat(120), []).length <= 63);
});
