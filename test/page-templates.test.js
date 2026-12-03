const assert = require('node:assert/strict');
const test = require('node:test');
const { sanitizePage } = require('../src/admin/pages');

test('page builder provides ten supported templates with valid editable blocks', async () => {
    const { PAGE_TEMPLATES } = await import('../admin/app/page-templates/index.mjs');
    const templateKeys = PAGE_TEMPLATES.map((template) => template.key);

    assert.equal(PAGE_TEMPLATES.length, 10);
    assert.equal(new Set(templateKeys).size, PAGE_TEMPLATES.length);

    for (const template of PAGE_TEMPLATES) {
        const blocks = template.create('Example page');
        assert.ok(Array.isArray(blocks) && blocks.length >= 1 && blocks.length <= 30, `${template.key} has a bounded block list`);
        if (template.key === 'blank') continue;

        assert.equal(sanitizePage({
            title: 'Example page',
            slug: 'example-page',
            navLabel: '',
            pageType: 'main',
            status: 'draft',
            blocks,
        }).blocks.length, blocks.length, `${template.key} creates valid page content`);
    }
});
