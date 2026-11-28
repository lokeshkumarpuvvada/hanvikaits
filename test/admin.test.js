const assert = require('node:assert/strict');
const { once } = require('node:events');
const http = require('node:http');
const test = require('node:test');
const createApp = require('../src/app');
const { sanitizeContent } = require('../src/admin/content');
const { getPool } = require('../src/admin/database');
const { getSmtpConfig } = require('../src/admin/mailer');
const { generateLoginCode, hashLoginCode } = require('../src/admin/security');
const siteData = require('../src/data/siteData');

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
    assert.equal(content.estimator.rates.perSystem, 1200);
});

test('content updates reject missing services and invalid text', () => {
    const missingService = {
        site: siteData.site,
        overview: siteData.overview,
        services: siteData.services.slice(1),
        estimator: siteData.estimator,
    };
    assert.throws(() => sanitizeContent(missingService), /service list is invalid/i);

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

test('SMTP login email configuration requires valid settings and encrypted transport', () => {
    const names = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];
    const previousValues = new Map(names.map((name) => [name, process.env[name]]));
    Object.assign(process.env, {
        SMTP_HOST: 'smtp.example.test',
        SMTP_PORT: '587',
        SMTP_SECURE: 'false',
        SMTP_USER: 'admin@example.test',
        SMTP_PASSWORD: 'test-credential',
        SMTP_FROM: 'Hanvika Admin <admin@example.test>',
    });

    try {
        const config = getSmtpConfig();
        assert.equal(config.port, 587);
        assert.equal(config.secure, false);
        assert.equal(config.requireTLS, true);

        process.env.SMTP_SECURE = 'maybe';
        assert.throws(() => getSmtpConfig(), /SMTP_SECURE must be either true or false/i);
    } finally {
        for (const [name, value] of previousValues) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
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

test('email sign-in explains when database setup is missing without breaking the public site', async (t) => {
    const previousOrigin = process.env.ADMIN_ORIGIN;
    const previousSecret = process.env.JWT_SECRET;
    const previousDatabase = process.env.DATABASE_URL;
    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    delete process.env.DATABASE_URL;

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
        if (previousDatabase === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabase;
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const homeResponse = await fetch(baseUrl);
    assert.equal(homeResponse.status, 200);

    const loginResponse = await fetch(`${baseUrl}/api/admin/auth/request-code`, {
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
