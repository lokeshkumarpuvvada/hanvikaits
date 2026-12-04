const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { COOKIE_NAME } = require('../src/admin/security');
const { runReadOnlyDemoApi } = require('../src/admin/workflows');

test('read-only API demo uses a fixed endpoint and exposes only bounded sample records', async () => {
    const previousFetch = global.fetch;
    let requestOptions;
    global.fetch = async (url, options) => {
        requestOptions = { url, options };
        return {
            ok: true,
            body: (async function* () {
                yield Buffer.from(JSON.stringify([
                    { id: 1, title: 'sample task', completed: false, userId: 99 },
                ]));
            }()),
        };
    };

    try {
        assert.deepEqual(await runReadOnlyDemoApi(), {
            source: 'JSONPlaceholder demo API',
            records: [{ id: 1, title: 'sample task', completed: false }],
        });
        assert.equal(requestOptions.url, 'https://jsonplaceholder.typicode.com/todos?_limit=5');
        assert.equal(requestOptions.options.method, 'GET');
        assert.equal(requestOptions.options.redirect, 'error');
        global.fetch = async () => ({
            ok: true,
            body: (async function* () {
                yield Buffer.alloc(20001, 65);
            }()),
        });
        await assert.rejects(runReadOnlyDemoApi(), { status: 502, message: /too large/i });
    } finally {
        global.fetch = previousFetch;
    }
});

test('workflow endpoints default new entries to disabled and run the local review without edits', async (t) => {
    const previousEnv = {
        ADMIN_ORIGIN: process.env.ADMIN_ORIGIN,
        DATABASE_SSL: process.env.DATABASE_SSL,
        DATABASE_URL: process.env.DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET,
    };
    const previousMethods = {
        connect: Pool.prototype.connect,
        end: Pool.prototype.end,
        query: Pool.prototype.query,
    };
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const workflowId = 'c0a80101-0000-4000-8000-000000000002';
    const pageId = 'c0a80101-0000-4000-8000-000000000003';
    const workflowRows = new Map();
    const auditEvents = [];
    let adminPermissions = ['integrations.manage', 'pages.view'];
    const page = {
        title: 'Support',
        slug: 'support',
        navLabel: '',
        status: 'draft',
        blocks: [
            { type: 'heading', level: 2, text: 'Get help' },
            { type: 'paragraph', text: 'Contact the support team.' },
        ],
    };

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            return { rows: [{
                id: adminId,
                email: 'admin@example.test',
                role: 'super_admin',
                active: true,
                auth_version: 0,
                email_verified_at: new Date(0),
                password_set: true,
                totp_enabled_at: new Date(0),
            }] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{ label: 'Super administrator', description: 'Full access.', permissions: adminPermissions }] };
        }
        if (sql.startsWith('select id, name, template_key as "templatekey", enabled, created_at, updated_at from admin_workflows')) {
            return { rows: [...workflowRows.values()] };
        }
        if (sql.startsWith('insert into admin_workflows')) {
            const workflow = {
                id: workflowId,
                name: params[0],
                templateKey: params[1],
                enabled: false,
                created_at: new Date(0),
                updated_at: new Date(0),
            };
            workflowRows.set(workflow.id, workflow);
            return { rows: [{ ...workflow }] };
        }
        if (sql.startsWith('select id, name, template_key as "templatekey", enabled from admin_workflows where id = $1 for update')) {
            const workflow = workflowRows.get(params[0]);
            return { rows: workflow ? [{ ...workflow }] : [] };
        }
        if (sql.startsWith('update admin_workflows set name = $1, enabled = $2')) {
            const workflow = workflowRows.get(params[3]);
            Object.assign(workflow, { name: params[0], enabled: params[1] });
            return { rows: [{ ...workflow }] };
        }
        if (sql.startsWith('select id, template_key as "templatekey", enabled from admin_workflows where id = $1')) {
            const workflow = workflowRows.get(params[0]);
            return { rows: workflow ? [{ id: workflow.id, templateKey: workflow.templateKey, enabled: workflow.enabled }] : [] };
        }
        if (sql.startsWith('select title, slug, nav_label as "navlabel", blocks, status from site_pages')) {
            return { rows: params[0] === pageId ? [{ ...page }] : [] };
        }
        if (sql.startsWith('insert into security_logs')) {
            auditEvents.push({ event: params[1], details: JSON.parse(params[2]) });
            return { rows: [] };
        }
        throw new Error(`Unexpected test SQL: ${sql}`);
    }

    Pool.prototype.query = fakeQuery;
    Pool.prototype.connect = async () => ({ query: fakeQuery, release() {} });
    Pool.prototype.end = async () => {};
    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
            server.closeAllConnections();
        });
        await closePool();
        Pool.prototype.connect = previousMethods.connect;
        Pool.prototype.end = previousMethods.end;
        Pool.prototype.query = previousMethods.query;
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    const token = jwt.sign({ sub: adminId, ver: 0, mfa: true }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const request = (method, path, body) => fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const createdResponse = await request('POST', '/workflows', {
        name: 'Local page reviewer',
        templateKey: 'local_page_review',
    });
    assert.equal(createdResponse.status, 201);
    assert.equal((await createdResponse.json()).workflow.enabled, false);

    const disabledRun = await request('POST', `/workflows/${workflowId}/run`, {});
    assert.equal(disabledRun.status, 409);

    const enabledResponse = await request('PATCH', `/workflows/${workflowId}`, { enabled: true });
    assert.equal(enabledResponse.status, 200);

    const runResponse = await request('POST', `/workflows/${workflowId}/run`, { pageId });
    assert.equal(runResponse.status, 200);
    const runResult = await runResponse.json();
    assert.equal(runResult.result.agent, 'Local page review (demo)');
    assert.equal(runResult.result.summary, '4 of 4 content checks passed.');
    assert.equal(page.blocks.length, 2);
    assert.deepEqual(auditEvents.map((event) => event.event), ['workflow.created', 'workflow.updated', 'workflow.run']);

    adminPermissions = ['integrations.manage'];
    const forbiddenReview = await request('POST', `/workflows/${workflowId}/run`, { pageId });
    assert.equal(forbiddenReview.status, 403);
});
