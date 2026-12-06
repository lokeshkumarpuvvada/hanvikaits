const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { EventEmitter, once } = require('node:events');
const { PassThrough } = require('node:stream');
const http = require('node:http');
const test = require('node:test');
const createApp = require('../src/app');
const { buildPgDumpConfig, streamPgDump } = require('../src/admin/backup');
const {
    sanitizeContent,
    sanitizeHomeSectionOrder,
    sanitizeHomeSectionVisibility,
    sanitizeToolsPage,
} = require('../src/admin/content');
const { getCustomDomain, getPageSubdomain, sanitizePage, sanitizeTheme } = require('../src/admin/pages');
const { sanitizeClientPageRevision } = require('../src/admin/page-client');
const { normalizeWorkflowInput, reviewPage } = require('../src/admin/workflows');
const { getPool } = require('../src/admin/database');
const { getMailConfig, sendLoginCode, sendPageClientLoginLink } = require('../src/admin/mailer');
const {
    COOKIE_NAME,
    PAGE_CLIENT_COOKIE_NAME,
    generateLoginCode,
    hashLoginCode,
    hashPassword,
    setAuthCookie,
    setPageClientAuthCookie,
    verifyPassword,
} = require('../src/admin/security');
const siteData = require('../src/data/siteData');

test('database backup config keeps credentials out of process arguments', async () => {
    const previousDatabaseUrl = process.env.DATABASE_URL;
    const previousDatabaseSsl = process.env.DATABASE_SSL;
    const previousDatabaseSslCa = process.env.DATABASE_SSL_CA;
    process.env.DATABASE_URL = 'postgresql://backup%40user:pass%3Aword@db.example.test:5433/site%20data?sslmode=require&channel_binding=require';
    process.env.DATABASE_SSL = 'true';
    delete process.env.DATABASE_SSL_CA;

    let config;
    try {
        config = await buildPgDumpConfig();
        assert.deepEqual(config.args, ['--format=plain', '--no-owner', '--no-acl', '--no-password']);
        assert.equal(config.env.PGHOST, 'db.example.test');
        assert.equal(config.env.PGPORT, '5433');
        assert.equal(config.env.PGDATABASE, 'site data');
        assert.equal(config.env.PGUSER, 'backup@user');
        assert.equal(config.env.PGPASSWORD, 'pass:word');
        assert.equal(config.env.PGSSLMODE, 'verify-full');
        assert.equal(config.env.PGCHANNELBINDING, 'require');
        assert.equal('DATABASE_URL' in config.env, false);
        assert.equal(JSON.stringify(config.args).includes('pass:word'), false);
    } finally {
        if (config) await config.cleanup();
        if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabaseUrl;
        if (previousDatabaseSsl === undefined) delete process.env.DATABASE_SSL;
        else process.env.DATABASE_SSL = previousDatabaseSsl;
        if (previousDatabaseSslCa === undefined) delete process.env.DATABASE_SSL_CA;
        else process.env.DATABASE_SSL_CA = previousDatabaseSslCa;
    }
});

test('database backup config rejects incomplete and non-PostgreSQL connection URLs', async () => {
    const previousDatabaseUrl = process.env.DATABASE_URL;
    try {
        process.env.DATABASE_URL = 'mysql://backup:secret@db.example.test/site';
        await assert.rejects(buildPgDumpConfig(), {
            message: /complete PostgreSQL connection string/i,
            status: 503,
        });
        process.env.DATABASE_URL = 'postgresql://backup@db.example.test/site';
        await assert.rejects(buildPgDumpConfig(), {
            message: /complete PostgreSQL connection string/i,
            status: 503,
        });
    } finally {
        if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabaseUrl;
    }
});

test('database backup TLS certificate is temporary and cleaned up', async () => {
    const previousDatabaseUrl = process.env.DATABASE_URL;
    const previousDatabaseSsl = process.env.DATABASE_SSL;
    const previousDatabaseSslCa = process.env.DATABASE_SSL_CA;
    process.env.DATABASE_URL = 'postgresql://backup:secret@db.example.test/site';
    delete process.env.DATABASE_SSL;
    process.env.DATABASE_SSL_CA = 'temporary test certificate';

    let config;
    try {
        config = await buildPgDumpConfig();
        const certificatePath = config.env.PGSSLROOTCERT;
        assert.equal(await fs.readFile(certificatePath, 'utf8'), 'temporary test certificate');
        await config.cleanup();
        await assert.rejects(fs.access(certificatePath));
    } finally {
        if (config) await config.cleanup();
        if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabaseUrl;
        if (previousDatabaseSsl === undefined) delete process.env.DATABASE_SSL;
        else process.env.DATABASE_SSL = previousDatabaseSsl;
        if (previousDatabaseSslCa === undefined) delete process.env.DATABASE_SSL_CA;
        else process.env.DATABASE_SSL_CA = previousDatabaseSslCa;
    }
});

test('database backup verifies TLS using Node trusted roots when no provider CA is configured', async () => {
    const previousDatabaseUrl = process.env.DATABASE_URL;
    const previousDatabaseSsl = process.env.DATABASE_SSL;
    const previousDatabaseSslCa = process.env.DATABASE_SSL_CA;
    process.env.DATABASE_URL = 'postgresql://backup:secret@db.example.test/site?sslmode=verify-full';
    delete process.env.DATABASE_SSL;
    delete process.env.DATABASE_SSL_CA;

    let config;
    try {
        config = await buildPgDumpConfig();
        assert.equal(config.env.PGSSLMODE, 'verify-full');
        assert.match(await fs.readFile(config.env.PGSSLROOTCERT, 'utf8'), /-----BEGIN CERTIFICATE-----/);
    } finally {
        if (config) await config.cleanup();
        if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabaseUrl;
        if (previousDatabaseSsl === undefined) delete process.env.DATABASE_SSL;
        else process.env.DATABASE_SSL = previousDatabaseSsl;
        if (previousDatabaseSslCa === undefined) delete process.env.DATABASE_SSL_CA;
        else process.env.DATABASE_SSL_CA = previousDatabaseSslCa;
    }
});

test('database backup stream ends only after pg_dump exits successfully', async () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.kill = () => true;
    const response = new PassThrough();
    let output = '';
    response.setEncoding('utf8');
    response.on('data', (chunk) => { output += chunk; });

    const completed = streamPgDump(child, response);
    child.stdout.end('SELECT 1;\n');
    await once(child.stdout, 'end');
    await new Promise((resolve) => setImmediate(resolve));
    child.emit('close', 0);
    await completed;
    assert.equal(output, 'SELECT 1;\n');
    assert.equal(response.writableEnded, true);
});

test('database backup stream reports pg_dump failures', async () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    const response = new PassThrough();
    const completed = streamPgDump(child, response);
    child.stderr.end('pg_dump: error: server version: 17.5; pg_dump version: 16.5; aborting because of server version mismatch');
    await once(child.stderr, 'end');
    child.stdout.end();
    await once(child.stdout, 'end');
    await new Promise((resolve) => setImmediate(resolve));
    child.emit('close', 1);
    await assert.rejects(completed, (error) => {
        assert.match(error.message, /client version is incompatible/i);
        assert.equal(error.publicMessage, error.message);
        assert.equal(error.message.includes('17.5'), false);
        return true;
    });
});

test('database backup stream identifies a missing pg_dump executable', async () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    const response = new PassThrough();
    const completed = streamPgDump(child, response);
    child.stdout.end();
    await once(child.stdout, 'end');
    child.emit('error', Object.assign(new Error('spawn pg_dump ENOENT'), { code: 'ENOENT' }));
    await assert.rejects(completed, /pg_dump is not installed/i);
});

test('database backup endpoint rejects cross-origin and unauthenticated requests', async (t) => {
    const previousOrigin = process.env.ADMIN_ORIGIN;
    const previousSecret = process.env.JWT_SECRET;
    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
            server.closeAllConnections();
        });
        if (previousOrigin === undefined) delete process.env.ADMIN_ORIGIN;
        else process.env.ADMIN_ORIGIN = previousOrigin;
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const url = `http://127.0.0.1:${server.address().port}/api/admin/backups/download`;
    const crossOriginResponse = await fetch(url, {
        method: 'POST',
        headers: { Origin: 'https://attacker.example' },
    });
    assert.equal(crossOriginResponse.status, 403);

    const missingOriginResponse = await fetch(url, { method: 'POST' });
    assert.equal(missingOriginResponse.status, 403);

    const unauthenticatedResponse = await fetch(url, {
        method: 'POST',
        headers: { Origin: 'http://localhost:3001' },
    });
    assert.equal(unauthenticatedResponse.status, 401);
});

test('page client sessions use a separate cookie and cannot authenticate as admins', async (t) => {
    const previousOrigin = process.env.ADMIN_ORIGIN;
    const previousSecret = process.env.JWT_SECRET;
    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
            server.closeAllConnections();
        });
        if (previousOrigin === undefined) delete process.env.ADMIN_ORIGIN;
        else process.env.ADMIN_ORIGIN = previousOrigin;
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const makeCookie = (setCookie) => {
        const cookie = {};
        setCookie({
            cookie: (name, value, options) => Object.assign(cookie, { name, value, options }),
        }, '00000000-0000-4000-8000-000000000001');
        return cookie;
    };
    const adminCookie = makeCookie(setAuthCookie);
    const clientCookie = makeCookie(setPageClientAuthCookie);
    assert.notEqual(COOKIE_NAME, PAGE_CLIENT_COOKIE_NAME);
    assert.equal(adminCookie.name, COOKIE_NAME);
    assert.equal(adminCookie.options.path, '/api/admin');
    assert.equal(clientCookie.name, PAGE_CLIENT_COOKIE_NAME);
    assert.equal(clientCookie.options.path, '/api/admin/client');

    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const clientWithAdminToken = await fetch(`${baseUrl}/client/pages`, {
        headers: { Cookie: `${adminCookie.name}=${adminCookie.value}` },
    });
    assert.equal(clientWithAdminToken.status, 401);

    const adminWithClientToken = await fetch(`${baseUrl}/auth/me`, {
        headers: { Cookie: `${clientCookie.name}=${clientCookie.value}` },
    });
    assert.equal(adminWithClientToken.status, 401);
});

test('content updates support approved fields and preserve structural data', () => {
    const input = {
        site: { ...siteData.site, name: 'Hanvika Admin Update', phone: '+91 98851 38489' },
        overview: siteData.overview.map((item) => ({ ...item })),
        services: siteData.services.map((service) => ({
            ...service,
            title: `${service.title} Updated`,
            summary: `${service.summary} Updated`,
            features: service.features.map((feature) => ({ ...feature })),
            images: service.images.map((image) => ({ ...image })),
        })),
        freelancing: {
            ...siteData.freelancing,
            description: 'Updated freelancer introduction.',
            cards: siteData.freelancing.cards.map((card, index) => (
                index === 0 ? { ...card, title: 'Updated network card' } : { ...card }
            )),
        },
        estimator: {
            defaults: { ...siteData.estimator.defaults },
            rates: { ...siteData.estimator.rates, perSystem: 1200 },
        },
    };
    input.services[0].icon = 'changed';
    input.services[0].images[0].alt = 'Updated illustration description';

    const content = sanitizeContent(input);
    assert.equal(content.site.name, 'Hanvika Admin Update');
    assert.equal(content.site.baseUrl, siteData.site.baseUrl);
    assert.equal(content.site.phoneLink, '+919885138489');
    assert.equal(content.services[0].title, `${siteData.services[0].title} Updated`);
    assert.equal(content.services[0].icon, siteData.services[0].icon);
    assert.equal(content.services[0].images[0].image, siteData.services[0].images[0].image);
    assert.equal(content.services[0].images[0].alt, 'Updated illustration description');
    assert.deepEqual(content.services[0].features, siteData.services[0].features);
    assert.equal(content.freelancing.description, 'Updated freelancer introduction.');
    assert.equal(content.freelancing.cards[0].title, 'Updated network card');
    assert.deepEqual(content.homeSectionVisibility, siteData.homeSectionVisibility);
    assert.deepEqual(
        sanitizeContent({ ...input, freelancing: undefined }).freelancing,
        siteData.freelancing,
    );
    assert.equal(content.estimator.rates.perSystem, 1200);
});

test('homepage visual layout only accepts a complete, unique section order', () => {
    const reordered = [...siteData.homeSectionOrder].reverse();
    assert.deepEqual(sanitizeHomeSectionOrder(reordered), reordered);
    assert.deepEqual(
        sanitizeContent({ ...siteData, homeSectionOrder: reordered }).homeSectionOrder,
        reordered,
    );
    assert.throws(
        () => sanitizeHomeSectionOrder(['home', 'services', 'services', 'estimator', 'contact']),
        /each supported section exactly once/i,
    );
});

test('homepage visibility defaults on, accepts partial updates, and rejects invalid flags', () => {
    assert.deepEqual(sanitizeHomeSectionVisibility(undefined), siteData.homeSectionVisibility);
    assert.deepEqual(
        sanitizeHomeSectionVisibility({ services: false, contact: false }),
        { ...siteData.homeSectionVisibility, services: false, contact: false },
    );
    assert.deepEqual(
        sanitizeContent({ ...siteData, homeSectionVisibility: { services: false } }).homeSectionVisibility,
        { ...siteData.homeSectionVisibility, services: false },
    );
    assert.throws(() => sanitizeHomeSectionVisibility({ services: 'false' }), /true or false/i);
    assert.throws(() => sanitizeHomeSectionVisibility({ unknown: false }), /supported sections/i);
});

test('tools page content supports safe edits, visibility, ordering, and external cards', () => {
    const toolsPage = {
        ...siteData.toolsPage,
        tools: [...siteData.toolsPage.tools].reverse().map((tool, index) => ({
            ...tool,
            visible: index !== 0,
            ...(index === 0 ? { title: 'Updated hidden tool' } : {}),
        })),
        customCards: [{
            id: 'custom-00000000-0000-4000-8000-000000000001',
            title: 'External reference',
            category: 'utility',
            description: 'A display-only link.',
            details: 'Opens the official reference in a new tab.',
            url: 'https://example.com/tools',
            visible: true,
        }],
        downloads: [
            ...siteData.toolsPage.downloads,
            {
                id: 'dl-draft',
                title: 'Draft project',
                license: 'Check license',
                description: 'Draft description.',
                details: 'Draft installation notes.',
                sourceUrl: '',
                releaseUrl: '',
                visible: false,
            },
        ],
    };

    const sanitized = sanitizeToolsPage(toolsPage);
    assert.equal(sanitized.tools[0].id, siteData.toolsPage.tools.at(-1).id);
    assert.equal(sanitized.tools[0].title, 'Updated hidden tool');
    assert.equal(sanitized.tools[0].visible, false);
    assert.equal(sanitized.customCards[0].url, 'https://example.com/tools');
    assert.equal(sanitized.downloads.at(-1).visible, false);
    assert.equal(sanitized.downloads.at(-1).sourceUrl, '');
});

test('tools page content rejects unsafe URLs and changes to built-in tool IDs', () => {
    const validCustomCard = {
        id: 'custom-00000000-0000-4000-8000-000000000001',
        title: 'External reference',
        category: 'utility',
        description: 'A display-only link.',
        details: '',
        url: 'https://example.com/',
        visible: true,
    };
    assert.throws(
        () => sanitizeToolsPage({
            ...siteData.toolsPage,
            customCards: [{ ...validCustomCard, url: 'javascript:alert(1)' }],
        }),
        /valid HTTPS URL/i,
    );
    assert.throws(
        () => sanitizeToolsPage({
            ...siteData.toolsPage,
            customCards: [{ ...validCustomCard, url: 'https://user:pass@example.com/' }],
        }),
        /without embedded credentials/i,
    );
    assert.throws(
        () => sanitizeToolsPage({
            ...siteData.toolsPage,
            tools: siteData.toolsPage.tools.map((tool, index) => (
                index === 0 ? { ...tool, id: 'new-tool' } : tool
            )),
        }),
        /tool 1 is invalid/i,
    );
});

test('workflow templates validate safe inputs and page review reports content checks', () => {
    assert.deepEqual(
        normalizeWorkflowInput({ name: ' Local review ', templateKey: 'local_page_review' }),
        { name: 'Local review', templateKey: 'local_page_review' },
    );
    assert.throws(
        () => normalizeWorkflowInput({ name: 'Unsafe', templateKey: 'custom_url', endpoint: 'https://example.test' }),
        /unsupported field/i,
    );
    const review = reviewPage({
        title: 'Support',
        slug: 'support',
        status: 'draft',
        blocks: [
            { type: 'heading', text: 'Get help' },
            { type: 'paragraph', text: 'Contact the support team.' },
        ],
    });
    assert.equal(review.agent, 'Local page review (demo)');
    assert.equal(review.summary, '4 of 4 content checks passed.');
    assert.ok(review.checks.every((check) => check.passed));
});

test('content updates reject missing services and invalid text', () => {
    const missingService = {
        site: siteData.site,
        overview: siteData.overview,
        services: siteData.services.slice(1),
        estimator: siteData.estimator,
    };
    assert.throws(() => sanitizeContent(missingService), /service list is invalid/i);
    assert.throws(() => sanitizeContent({
        ...siteData,
        freelancing: {
            ...siteData.freelancing,
            cards: Array(9).fill(siteData.freelancing.cards[0]),
        },
    }), /between 1 and 8 cards/i);

    const invalidTitle = {
        site: siteData.site,
        overview: siteData.overview,
        services: siteData.services.map((service, index) => ({
            ...service,
            features: service.features.map((feature) => ({ ...feature })),
            images: service.images.map((image) => ({ ...image })),
            title: index === 0 ? '<script>alert(1)</script>'.repeat(12) : service.title,
        })),
        estimator: siteData.estimator,
    };
    assert.throws(() => sanitizeContent(invalidTitle), /title must be a non-empty string/i);

    assert.throws(
        () => sanitizeContent({ ...siteData, site: { ...siteData.site, phone: 'not a phone' } }),
        /phone number must contain/i,
    );
    assert.throws(
        () => sanitizeContent({
            ...siteData,
            estimator: {
                defaults: siteData.estimator.defaults,
                rates: { ...siteData.estimator.rates, vpn: -1 },
            },
        }),
        /vpn rate must be an integer/i,
    );

    const invalidImage = {
        site: siteData.site,
        overview: siteData.overview,
        services: siteData.services.map((service) => ({
            ...service,
            features: service.features.map((feature) => ({ ...feature })),
            images: service.images.map((image) => ({ ...image })),
        })),
        estimator: siteData.estimator,
    };
    invalidImage.services[0].images[0].image = '../private.png';
    assert.throws(() => sanitizeContent(invalidImage), /approved library/i);
});

test('page content accepts only safe, bounded structured blocks and links', () => {
    const page = sanitizePage({
        title: 'Support',
        slug: 'support',
        subdomain: 'services',
        navLabel: 'Support',
        status: 'published',
        blocks: [
            { type: 'heading', level: 2, text: 'Get help' },
            { type: 'paragraph', text: '<script>not executable</script>' },
            { type: 'list', items: ['Networks', 'Servers'] },
            { type: 'link', text: 'Contact us', url: '/#contact' },
            { type: 'link', text: 'External help', url: 'https://example.test/help' },
        ],
        ignored: 'not persisted',
    });

    assert.equal(page.status, 'published');
    assert.equal(page.subdomain, 'services');
    assert.equal(page.pageType, 'main');
    assert.equal(page.layout.brandName, 'Support');
    assert.equal(sanitizePage({ ...page, subdomain: undefined }).subdomain, null);
    assert.equal(page.blocks[1].text, '<script>not executable</script>');
    assert.equal(Object.hasOwn(page, 'ignored'), false);
    assert.throws(() => sanitizePage({
        title: 'Unsafe',
        slug: 'bad/path',
        navLabel: '',
        blocks: [{ type: 'paragraph', text: 'text' }],
    }), /URL must use lowercase letters/i);
    assert.throws(() => sanitizePage({
        title: 'Unsafe',
        slug: 'unsafe',
        navLabel: '',
        blocks: [{ type: 'link', text: 'Open', url: 'javascript:alert(1)' }],
    }), /site path or HTTPS URL/i);
    assert.throws(() => sanitizePage({
        title: 'Unsafe',
        slug: 'unsafe',
        navLabel: '',
        blocks: [{ type: 'heading', level: 1, text: 'Not allowed' }],
    }), /level 2 or 3/i);
    assert.throws(() => sanitizePage({
        title: 'Unsafe',
        slug: 'unsafe',
        subdomain: 'admin',
        navLabel: '',
        blocks: [{ type: 'paragraph', text: 'text' }],
    }), /reserved host/i);
    assert.throws(() => sanitizePage({
        title: 'Unsafe',
        slug: 'unsafe',
        subdomain: 'two.labels',
        navLabel: '',
        blocks: [{ type: 'paragraph', text: 'text' }],
    }), /one DNS label/i);
    const standalone = sanitizePage({
        ...page,
        pageType: 'standalone',
        layout: {
            headerTemplate: 'navigation',
            footerTemplate: 'contact',
            brandName: 'Support Team',
            footerLinkText: 'Contact',
            footerLinkUrl: 'https://example.test/contact',
        },
    });
    assert.equal(standalone.pageType, 'standalone');
    assert.equal(standalone.layout.brandName, 'Support Team');
    assert.throws(() => sanitizePage({
        ...page,
        pageType: 'unknown',
    }), /Page type must be main or standalone/i);
    assert.throws(() => sanitizePage({
        ...page,
        pageType: 'standalone',
        layout: {
            footerTemplate: 'contact',
            footerLinkText: 'Contact',
            footerLinkUrl: 'javascript:alert(1)',
        },
    }), /Footer link must use a site path or HTTPS URL/i);
});

test('page client revisions can change only the fields explicitly assigned', () => {
    const current = sanitizePage({
        title: 'Client page',
        slug: 'client-page',
        navLabel: '',
        pageType: 'standalone',
        layout: { brandName: 'Client brand' },
        status: 'published',
        blocks: [{ type: 'paragraph', text: 'Original copy' }],
    });

    const contentOnly = sanitizeClientPageRevision(current, {
        blocks: [{ type: 'paragraph', text: 'Updated copy' }],
    }, { editContent: true, editLayout: false, editIdentity: false });
    assert.equal(contentOnly.blocks[0].text, 'Updated copy');
    assert.equal(contentOnly.title, current.title);
    assert.throws(() => sanitizeClientPageRevision(current, {
        title: 'Unauthorized title',
    }, { editContent: true, editLayout: false, editIdentity: false }), /fields assigned/i);
    assert.throws(() => sanitizeClientPageRevision(current, {
        status: 'draft',
    }, { editContent: true, editLayout: true, editIdentity: true }), /fields assigned/i);

    const layoutOnly = sanitizeClientPageRevision(current, {
        layout: { ...current.layout, brandName: 'Updated brand' },
    }, { editContent: false, editLayout: true, editIdentity: false });
    assert.equal(layoutOnly.layout.brandName, 'Updated brand');
});

test('page subdomains only resolve under the configured custom domain', () => {
    const previousCustomDomain = process.env.CUSTOM_DOMAIN;
    try {
        delete process.env.CUSTOM_DOMAIN;
        assert.equal(getPageSubdomain('services.hanvikaits.onrender.com'), null);
        process.env.CUSTOM_DOMAIN = 'hanvikaits.example';
        assert.equal(getCustomDomain(), 'hanvikaits.example');
        assert.equal(getPageSubdomain('services.hanvikaits.example'), 'services');
        assert.equal(getPageSubdomain('nested.services.hanvikaits.example'), null);
        assert.equal(getPageSubdomain('admin.hanvikaits.example'), null);
        assert.equal(getPageSubdomain('services.other.example'), null);
        process.env.CUSTOM_DOMAIN = 'hanvikaits.onrender.com';
        assert.throws(getCustomDomain, /custom root domain/i);
    } finally {
        if (previousCustomDomain === undefined) delete process.env.CUSTOM_DOMAIN;
        else process.env.CUSTOM_DOMAIN = previousCustomDomain;
    }
});

test('custom theme validates colors and supported font presets', () => {
    assert.deepEqual(sanitizeTheme({
        background: '#090718',
        surface: '#11102a',
        text: '#f3f2ff',
        accent: '#4de3e5',
        ignored: 'url(javascript:alert(1))',
    }), {
        background: '#090718',
        surface: '#11102a',
        text: '#f3f2ff',
        accent: '#4de3e5',
        fontPreset: 'modern',
        autoMatch: false,
    });
    assert.throws(() => sanitizeTheme({
        background: 'red;}</style>',
        surface: '#11102a',
        text: '#f3f2ff',
        accent: '#4de3e5',
    }), /six-digit hex color/i);
    assert.equal(sanitizeTheme({
        background: '#090718',
        surface: '#11102a',
        text: '#f3f2ff',
        accent: '#4de3e5',
        fontPreset: 'editorial',
    }).fontPreset, 'editorial');
    assert.throws(() => sanitizeTheme({
        background: '#090718',
        surface: '#11102a',
        text: '#f3f2ff',
        accent: '#4de3e5',
        fontPreset: 'url(javascript:alert(1))',
    }), /supported website font preset/i);
    assert.throws(() => sanitizeTheme({
        background: '#090718',
        surface: '#11102a',
        text: '#f3f2ff',
        accent: '#4de3e5',
        autoMatch: 'yes',
    }), /automatic theme matching/i);
});

test('website theme recommendations match the site content and fall back safely', async () => {
    const { recommendWebsiteTheme } = await import('../admin/app/theme-recommendation.mjs');
    assert.equal(recommendWebsiteTheme({
        site: { name: 'SecureTech', description: 'Network and cloud infrastructure support' },
        services: [],
    }).id, 'secure-technology');
    assert.equal(recommendWebsiteTheme({
        site: { name: 'Northstar Legal', description: 'Law firm and accounting advisory' },
        services: [],
    }).id, 'editorial');
    assert.equal(recommendWebsiteTheme({
        site: { name: 'Studio', description: 'Creative design and photography' },
        services: [],
    }).id, 'creative-studio');
    assert.equal(recommendWebsiteTheme({ site: { name: 'Local company' }, services: [] }).id, 'modern-trust');
});

test('email sign-in codes are six digits and are bound to their admin account', () => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    try {
        const code = generateLoginCode();
        assert.match(code, /^\d{6}$/);
        assert.match(hashLoginCode('admin-one', code), /^[a-f0-9]{64}$/);
        assert.notEqual(hashLoginCode('admin-one', code), hashLoginCode('admin-two', code));
    } finally {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    }
});

test('admin passwords are salted scrypt hashes and verify without exposing plaintext', async () => {
    const password = 'correct-horse-battery-staple';
    const encodedHash = await hashPassword(password);

    assert.match(encodedHash, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    assert.notEqual(encodedHash, password);
    assert.notEqual(await hashPassword(password), encodedHash);
    assert.equal(await verifyPassword(password, encodedHash), true);
    assert.equal(await verifyPassword('wrong-password', encodedHash), false);
    assert.equal(await verifyPassword(password, 'invalid-hash'), false);
    await assert.rejects(hashPassword('short'), /12 to 128 characters/i);
});

test('SMTP login email configuration requires valid settings and encrypted transport', () => {
    const env = {
        ADMIN_EMAIL_PROVIDER: 'smtp',
        SMTP_HOST: 'smtp.example.test',
        SMTP_PORT: '587',
        SMTP_SECURE: 'false',
        SMTP_USER: 'admin@example.test',
        SMTP_PASSWORD: 'test-credential',
        SMTP_FROM: 'Hanvika Admin <admin@example.test>',
    };

    const config = getMailConfig(env);
    assert.equal(config.provider, 'smtp');
    assert.equal(config.port, 587);
    assert.equal(config.secure, false);
    assert.equal(config.requireTLS, true);

    assert.throws(
        () => getMailConfig({ ...env, SMTP_SECURE: 'maybe' }),
        /SMTP_SECURE must be either true or false/i,
    );
});

test('Gmail API configuration requires OAuth credentials and a sender', () => {
    assert.deepEqual(getMailConfig({
        ADMIN_EMAIL_PROVIDER: 'gmail-api',
        GOOGLE_OAUTH_CLIENT_ID: 'test-client-id',
        GOOGLE_OAUTH_CLIENT_SECRET: 'test-client-secret',
        GOOGLE_OAUTH_REFRESH_TOKEN: 'test-refresh-token',
        GMAIL_FROM: 'admin@example.test',
    }), {
        provider: 'gmail-api',
        clientId: 'test-client-id',
        clientSecret: 'test-client-secret',
        refreshToken: 'test-refresh-token',
        from: 'admin@example.test',
    });
    assert.throws(
        () => getMailConfig({ ADMIN_EMAIL_PROVIDER: 'gmail-api' }),
        /GOOGLE_OAUTH_CLIENT_ID.*GMAIL_FROM must be configured/i,
    );
    assert.throws(
        () => getMailConfig({ ADMIN_EMAIL_PROVIDER: 'unknown' }),
        /ADMIN_EMAIL_PROVIDER must be either smtp or gmail-api/i,
    );
    assert.throws(
        () => getMailConfig({
            ADMIN_EMAIL_PROVIDER: 'gmail-api',
            GOOGLE_OAUTH_CLIENT_ID: 'test-client-id',
            GOOGLE_OAUTH_CLIENT_SECRET: 'test-client-secret',
            GOOGLE_OAUTH_REFRESH_TOKEN: 'test-refresh-token',
            GMAIL_FROM: 'admin@example.test\r\nBcc: other@example.test',
        }),
        /GMAIL_FROM must not contain line breaks/i,
    );
});

test('Gmail API sends login email over HTTPS and reports delivery failures', async () => {
    const config = getMailConfig({
        ADMIN_EMAIL_PROVIDER: 'gmail-api',
        GOOGLE_OAUTH_CLIENT_ID: 'test-client-id',
        GOOGLE_OAUTH_CLIENT_SECRET: 'test-client-secret',
        GOOGLE_OAUTH_REFRESH_TOKEN: 'test-refresh-token',
        GMAIL_FROM: 'admin@example.test',
    });
    const originalFetch = global.fetch;
    const requests = [];

    try {
        global.fetch = async (url, options) => {
            requests.push({ url, options });
            if (url === 'https://oauth2.googleapis.com/token') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ access_token: 'test-access-token' }),
                };
            }
            return { ok: true, status: 200 };
        };
        await assert.rejects(
            sendLoginCode(config, 'admin@example.test', '12<script>'),
            /exactly six digits/i,
        );
        await sendLoginCode(config, 'admin@example.test', '123456');
        assert.equal(requests.length, 2);
        assert.equal(requests[0].url, 'https://oauth2.googleapis.com/token');
        assert.equal(requests[0].options.method, 'POST');
        assert.equal(new URLSearchParams(requests[0].options.body).get('grant_type'), 'refresh_token');
        assert.equal(requests[1].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
        assert.equal(requests[1].options.headers.Authorization, 'Bearer test-access-token');
        const rawMessage = Buffer.from(
            JSON.parse(requests[1].options.body).raw,
            'base64url',
        ).toString('utf8');
        assert.match(rawMessage, /^From: admin@example\.test\r\n/m);
        assert.match(rawMessage, /^To: admin@example\.test\r\n/m);
        assert.match(rawMessage, /Content-Type: multipart\/alternative/);
        const codeBoundary = rawMessage.match(/boundary="([^"]+)"/)[1];
        const [codeTextPart, codeHtmlPart] = rawMessage.split(`--${codeBoundary}`).slice(1, 3);
        const codeText = Buffer.from(
            codeTextPart.split('\r\n\r\n').slice(1).join('\r\n\r\n').trim(),
            'base64',
        ).toString('utf8');
        const codeHtml = Buffer.from(
            codeHtmlPart.split('\r\n\r\n').slice(1).join('\r\n\r\n').trim(),
            'base64',
        ).toString('utf8');
        assert.match(codeText, /Verify your Admin sign-in/);
        assert.match(codeText, /123456/);
        assert.match(codeText, /complete the verification steps shown on your Admin sign-in page/i);
        assert.match(codeText, /Protected Super Admin sign-ins require a second authenticator step/i);
        assert.match(codeHtml, /<code[^>]*>123456<\/code>/);
        assert.match(codeHtml, /user-select:all/);
        assert.match(codeHtml, /HANVIKA/);
        assert.match(codeHtml, /IT SOLUTIONS/);
        assert.match(codeHtml, /Verify your Admin sign-in/);
        assert.match(codeHtml, /select and copy the code above/i);
        assert.match(codeHtml, /choose <strong>Paste copied code<\/strong> or paste it into the code field/i);
        assert.match(codeHtml, /choose <strong>Verify and sign in<\/strong>/i);
        assert.match(codeHtml, /expires in 10 minutes/);

        requests.length = 0;
        await sendPageClientLoginLink(config, 'client@example.test', 'https://example.test/client/verify#token=secret');
        const clientEmail = Buffer.from(
            JSON.parse(requests[1].options.body).raw,
            'base64url',
        ).toString('utf8');
        const boundary = clientEmail.match(/boundary="([^"]+)"/)[1];
        const [plainPart, htmlPart] = clientEmail.split(`--${boundary}`).slice(1, 3);
        const plainBody = Buffer.from(
            plainPart.split('\r\n\r\n').slice(1).join('\r\n\r\n').trim(),
            'base64',
        ).toString('utf8');
        const htmlBody = Buffer.from(
            htmlPart.split('\r\n\r\n').slice(1).join('\r\n\r\n').trim(),
            'base64',
        ).toString('utf8');
        assert.match(clientEmail, /multipart\/alternative/);
        assert.match(clientEmail, /^To: client@example\.test\r\n/m);
        assert.match(plainBody, /Welcome to the Hanvika Client Portal/);
        assert.match(htmlBody, /Access Client Portal/);
        assert.match(htmlBody, /HANVIKA/);
        assert.match(htmlBody, /IT SOLUTIONS/);
        assert.match(htmlBody, /https:\/\/example\.test\/client\/verify#token=secret/);

        global.fetch = async (url) => {
            if (url === 'https://oauth2.googleapis.com/token') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ access_token: 'test-access-token' }),
                };
            }
            return { ok: false, status: 403 };
        };
        await assert.rejects(
            sendLoginCode(config, 'admin@example.test', '123456'),
            /Gmail API send request returned HTTP 403/i,
        );
    } finally {
        global.fetch = originalFetch;
    }
});

test('database URLs without credentials fail with an actionable setup error', () => {
    const previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://owner@db.example.test/hanvika';
    try {
        assert.throws(
            () => getPool(),
            /DATABASE_URL is incomplete: include the database username, password, host, and database name/i,
        );
    } finally {
        if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabaseUrl;
    }
});

test('Admin sign-in link request explains missing database setup without breaking the public site', async (t) => {
    const previousEnv = {
        ADMIN_EMAIL_PROVIDER: process.env.ADMIN_EMAIL_PROVIDER,
        ADMIN_ORIGIN: process.env.ADMIN_ORIGIN,
        DATABASE_URL: process.env.DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET,
        SMTP_FROM: process.env.SMTP_FROM,
        SMTP_HOST: process.env.SMTP_HOST,
        SMTP_PASSWORD: process.env.SMTP_PASSWORD,
        SMTP_PORT: process.env.SMTP_PORT,
        SMTP_SECURE: process.env.SMTP_SECURE,
        SMTP_USER: process.env.SMTP_USER,
    };
    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    process.env.ADMIN_EMAIL_PROVIDER = 'smtp';
    process.env.SMTP_FROM = 'Hanvika Admin <admin@example.test>';
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_PASSWORD = 'test-password';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    process.env.SMTP_USER = 'admin@example.test';
    delete process.env.DATABASE_URL;

    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
            server.closeAllConnections();
        });
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const homeResponse = await fetch(baseUrl);
    assert.equal(homeResponse.status, 200);

    const loginResponse = await fetch(`${baseUrl}/api/admin/auth/request-link`, {
        method: 'POST',
        headers: {
            Origin: 'http://localhost:3001',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@example.com' }),
    });
    assert.equal(loginResponse.status, 503);
    assert.match((await loginResponse.json()).error, /DATABASE_URL/);
});

test('admin frontend proxy preserves the /admin base path', async (t) => {
    const previousAdminAppUrl = process.env.ADMIN_APP_URL;
    const adminContentSecurityPolicy = "default-src 'self'; script-src 'self' 'unsafe-inline'";
    const upstream = http.createServer((req, res) => {
        res.setHeader('Content-Security-Policy', adminContentSecurityPolicy);
        res.end(req.url);
    });
    upstream.listen(0, '127.0.0.1');
    await once(upstream, 'listening');
    process.env.ADMIN_APP_URL = `http://127.0.0.1:${upstream.address().port}`;

    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await Promise.all([server, upstream].map((activeServer) => new Promise((resolve, reject) => {
            activeServer.close((error) => error ? reject(error) : resolve());
            activeServer.closeAllConnections();
        })));
        if (previousAdminAppUrl === undefined) delete process.env.ADMIN_APP_URL;
        else process.env.ADMIN_APP_URL = previousAdminAppUrl;
    });

    const response = await fetch(`http://127.0.0.1:${server.address().port}/admin/_next/static/chunk.js`);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '/admin/_next/static/chunk.js');
    assert.equal(response.headers.get('content-security-policy'), adminContentSecurityPolicy);
});
