const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { COOKIE_NAME } = require('../src/admin/security');
const {
    checkWebsite,
    checkAndSaveUptimeTarget,
    normalizeIntervalMinutes,
    normalizeUptimeTarget,
    requestWebsite,
    runDueUptimeChecks,
} = require('../src/admin/uptime');

test('uptime targets accept public HTTP(S) URLs and reject unsafe URL components', () => {
    assert.equal(normalizeUptimeTarget('https://example.com/status').href, 'https://example.com/status');
    assert.equal(normalizeUptimeTarget('http://example.com/').href, 'http://example.com/');

    for (const value of [
        'ftp://example.com',
        'https://user:password@example.com',
        'https://example.com/status?token=secret',
        'https://example.com/status#section',
        'http://localhost:3000',
        'http://127.0.0.1',
        'http://10.0.0.5',
        'http://service.internal',
    ]) {
        assert.throws(() => normalizeUptimeTarget(value), /public HTTP or HTTPS URL/i);
    }
});

test('uptime intervals must be whole minutes between 5 minutes and 24 hours', () => {
    assert.equal(normalizeIntervalMinutes(5), 5);
    assert.equal(normalizeIntervalMinutes(1440), 1440);
    assert.throws(() => normalizeIntervalMinutes(4), /between 5 minutes and 24 hours/i);
    assert.throws(() => normalizeIntervalMinutes(1441), /between 5 minutes and 24 hours/i);
    assert.throws(() => normalizeIntervalMinutes(10.5), /between 5 minutes and 24 hours/i);
});

test('uptime checks classify successful and unsuccessful HTTP responses', async () => {
    const calls = [];
    let time = 100;
    const dependencies = {
        lookup: async () => [{ address: '93.184.216.34', family: 4 }],
        requester: async (url, address, timeout) => {
            calls.push({ url: url.href, address, timeout });
            return 204;
        },
        now: () => {
            const current = time;
            time += 12;
            return current;
        },
    };

    assert.deepEqual(await checkWebsite('https://example.com/health', dependencies), {
        status: 'online',
        httpStatus: 204,
        responseTimeMs: 12,
    });
    assert.equal(calls[0].url, 'https://example.com/health');
    assert.equal(calls[0].address.address, '93.184.216.34');
    assert.equal(calls[0].timeout, 8000);

    const unavailable = await checkWebsite('https://example.com', {
        ...dependencies,
        requester: async () => 503,
    });
    assert.equal(unavailable.status, 'offline');
    assert.equal(unavailable.httpStatus, 503);
});

test('uptime checks do not request targets resolving to private addresses', async () => {
    let requested = false;
    const result = await checkWebsite('https://example.com', {
        lookup: async () => [{ address: '127.0.0.1', family: 4 }],
        requester: async () => {
            requested = true;
            return 200;
        },
    });

    assert.equal(result.status, 'offline');
    assert.equal(result.httpStatus, null);
    assert.equal(requested, false);
});

test('pinned website requests support Node lookup in all-address mode', async (t) => {
    const server = http.createServer((_request, response) => {
        response.writeHead(204);
        response.end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
            server.closeAllConnections();
        });
    });

    const url = new URL(`http://example.com:${server.address().port}/health`);
    const status = await requestWebsite(url, { address: '127.0.0.1', family: 4 }, 1000);

    assert.equal(status, 204);
});

test('uptime checks overwrite only the current status for a target', async () => {
    const values = [];
    const target = { id: 'target-1', url: 'https://example.com' };
    const pool = {
        async query(query, params) {
            assert.match(query, /UPDATE uptime_targets\s+SET last_status/);
            values.push(...params);
            return { rows: [{ ...target, lastStatus: params[0] }] };
        },
    };

    const updated = await checkAndSaveUptimeTarget(pool, target, {
        checker: async () => ({ status: 'online', httpStatus: 200, responseTimeMs: 42 }),
    });

    assert.equal(updated.lastStatus, 'online');
    assert.deepEqual(values, ['online', 200, 42, target.id]);
});

test('uptime scheduler selects due rows using their configured intervals', async () => {
    const dueTargets = [
        { id: 'target-1', url: 'https://one.example.com' },
        { id: 'target-2', url: 'https://two.example.com' },
    ];
    let queryText = '';
    let queryValues;
    const pool = {
        async query(query, values) {
            queryText = query;
            queryValues = values;
            return { rows: dueTargets };
        },
    };
    const checked = [];

    const count = await runDueUptimeChecks(pool, async (_pool, target, options) => {
        checked.push({ target, options });
        return target;
    });

    assert.equal(count, dueTargets.length);
    assert.match(queryText, /last_checked_at <= NOW\(\) - \(interval_minutes \* INTERVAL '1 minute'\)/);
    assert.deepEqual(queryValues, [25]);
    assert.deepEqual(checked.map(({ target }) => target.id), ['target-1', 'target-2']);
    assert.ok(checked.every(({ options }) => options.skipIfActive));
});

test('uptime admin API saves targets and intervals behind admin permissions', async (t) => {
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
    const targetId = 'c0a80101-0000-4000-8000-000000000002';
    const targets = new Map();
    let permissions = ['dashboard.view', 'integrations.manage'];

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
            return { rows: [{ label: 'Super administrator', description: 'Full access.', permissions }] };
        }
        if (sql.startsWith('select count(*)::int as count from uptime_targets')) {
            return { rows: [{ count: targets.size }] };
        }
        if (sql.startsWith('select id, url, interval_minutes as "intervalminutes"')) {
            return { rows: [...targets.values()] };
        }
        if (sql.startsWith('insert into uptime_targets')) {
            if ([...targets.values()].some((target) => target.url === params[0])) {
                const error = new Error('Duplicate target.');
                error.code = '23505';
                throw error;
            }
            const target = {
                id: targetId,
                url: params[0],
                intervalMinutes: params[1],
                lastStatus: null,
                lastHttpStatus: null,
                lastResponseMs: null,
                lastCheckedAt: null,
            };
            targets.set(target.id, target);
            return { rows: [{ ...target }] };
        }
        if (sql.startsWith('update uptime_targets set interval_minutes')) {
            const target = targets.get(params[1]);
            if (!target) return { rows: [] };
            target.intervalMinutes = params[0];
            return { rows: [{ ...target }] };
        }
        if (sql.startsWith('delete from uptime_targets')) {
            const target = targets.get(params[0]);
            if (!target) return { rows: [] };
            targets.delete(params[0]);
            return { rows: [{ id: params[0] }] };
        }
        if (sql.startsWith('insert into security_logs')) return { rows: [] };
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
    const request = (method, path, body, authenticated = true) => fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            ...(authenticated ? { Cookie: `${COOKIE_NAME}=${token}` } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const unauthorized = await request('GET', '/uptime/targets', undefined, false);
    assert.equal(unauthorized.status, 401);

    const invalidTarget = await request('POST', '/uptime/targets', {
        url: 'http://localhost:3000',
        intervalMinutes: 10,
    });
    assert.equal(invalidTarget.status, 400);

    const created = await request('POST', '/uptime/targets', {
        url: 'https://example.com/status',
        intervalMinutes: 15,
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).target.intervalMinutes, 15);

    const duplicate = await request('POST', '/uptime/targets', {
        url: 'https://example.com/status',
        intervalMinutes: 10,
    });
    assert.equal(duplicate.status, 409);

    const updated = await request('PATCH', `/uptime/targets/${targetId}`, { intervalMinutes: 30 });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).target.intervalMinutes, 30);

    permissions = ['dashboard.view'];
    const forbiddenCreate = await request('POST', '/uptime/targets', {
        url: 'https://another-example.com',
        intervalMinutes: 10,
    });
    assert.equal(forbiddenCreate.status, 403);

    permissions = ['dashboard.view', 'integrations.manage'];
    const deleted = await request('DELETE', `/uptime/targets/${targetId}`);
    assert.equal(deleted.status, 204);
    assert.equal(targets.size, 0);
});
