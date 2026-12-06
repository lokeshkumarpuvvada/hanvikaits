const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const test = require('node:test');
const { closePool } = require('../src/admin/database');
const { COOKIE_NAME, encryptAdminSecret } = require('../src/admin/security');

const webPush = {
    setVapidDetails() {},
    async sendNotification() {
        return { statusCode: 201 };
    },
};
const originalModuleLoad = Module._load;
Module._load = function loadWithFakeWebPush(request, parent, isMain) {
    if (request === 'web-push') return webPush;
    return originalModuleLoad.call(this, request, parent, isMain);
};
const createApp = require('../src/app');
Module._load = originalModuleLoad;
const { getVapidKeys, normalizePushSubscription } = require('../src/admin/push');

test('push subscriptions require valid Android FCM endpoints and P-256 keys', () => {
    const previousKey = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
    process.env.ADMIN_TOTP_ENCRYPTION_KEY = 'test-totp-encryption-key-with-at-least-32-bytes';
    try {
        const keys = getVapidKeys();
        assert.deepEqual(getVapidKeys(), keys);
        assert.equal(Buffer.from(keys.publicKey, 'base64url').length, 65);

        const ecdh = crypto.createECDH('prime256v1');
        ecdh.generateKeys();
        const subscription = {
            endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint',
            keys: {
                p256dh: ecdh.getPublicKey('base64url'),
                auth: Buffer.alloc(16, 2).toString('base64url'),
            },
        };
        assert.deepEqual(normalizePushSubscription(subscription).endpoint, subscription.endpoint);
        assert.throws(
            () => normalizePushSubscription({ ...subscription, endpoint: 'https://example.test/push' }),
            (error) => error.status === 400,
        );
        assert.throws(
            () => normalizePushSubscription({
                ...subscription,
                keys: { ...subscription.keys, p256dh: Buffer.alloc(65, 1).toString('base64url') },
            }),
            (error) => error.status === 400,
        );
    } finally {
        if (previousKey === undefined) delete process.env.ADMIN_TOTP_ENCRYPTION_KEY;
        else process.env.ADMIN_TOTP_ENCRYPTION_KEY = previousKey;
    }
});

test('Super Admin push approval uses one-time challenge capabilities and creates a single-use session', async (t) => {
    const envKeys = [
        'ADMIN_ORIGIN',
        'ADMIN_SUPER_ADMIN_EMAIL',
        'ADMIN_TOTP_ENCRYPTION_KEY',
        'DATABASE_SSL',
        'DATABASE_URL',
        'JWT_SECRET',
    ];
    const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
    const previousMethods = {
        connect: Pool.prototype.connect,
        end: Pool.prototype.end,
        query: Pool.prototype.query,
        sendNotification: webPush.sendNotification,
    };
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const approvalDeviceId = 'c0a80101-0000-4000-8000-000000000002';
    const account = {
        id: adminId,
        auth_version: 4,
        email: 'owner@example.test',
        role: 'super_admin',
        active: true,
        email_verified_at: new Date(0),
        email_verification_required: false,
        totp_enabled_at: new Date(0),
    };
    const subscription = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint',
        expirationTime: null,
        keys: {
            p256dh: Buffer.alloc(65, 1).toString('base64url'),
            auth: Buffer.alloc(16, 2).toString('base64url'),
        },
    };
    const deliveredPayloads = [];
    const auditEvents = [];
    const approvedDeviceUpdates = [];
    let challenge = null;

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = account.email;
    process.env.ADMIN_TOTP_ENCRYPTION_KEY = 'test-totp-encryption-key-with-at-least-32-bytes';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    const encryptedSubscription = encryptAdminSecret(JSON.stringify(subscription));

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            return { rows: params[0] === adminId ? [{ ...account, password_set: true }] : [] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{ label: 'Super Admin', description: '', permissions: [] }] };
        }
        if (sql.startsWith('select id, auth_version from admin_users')) {
            return { rows: params[0] === account.email ? [{ id: adminId, auth_version: account.auth_version }] : [] };
        }
        if (sql.startsWith('select id, subscription_encrypted from admin_push_subscriptions')) {
            return { rows: params[0] === adminId ? [{ id: approvalDeviceId, subscription_encrypted: encryptedSubscription }] : [] };
        }
        if (sql.startsWith('delete from admin_push_login_challenges')) return { rows: [] };
        if (sql.startsWith('insert into admin_push_login_challenges')) {
            challenge = {
                id: params[0],
                user_id: params[1],
                auth_version: params[2],
                approval_token_hash: params[3],
                polling_token_hash: params[4],
                status: 'pending',
                consumed_at: false,
            };
            return { rows: [] };
        }
        if (sql.startsWith('select id, user_id from admin_push_login_challenges')) {
            return {
                rows: challenge
                    && challenge.id === params[0]
                    && challenge.approval_token_hash === params[1]
                    && challenge.status === 'pending'
                    && !challenge.consumed_at
                    ? [{ id: challenge.id, user_id: challenge.user_id }]
                    : [],
            };
        }
        if (sql.startsWith('select id from admin_push_subscriptions') && params[0] === approvalDeviceId) {
            return { rows: [{ id: approvalDeviceId }] };
        }
        if (sql.startsWith('update admin_push_subscriptions set last_approved_at')) {
            if (params[0] === approvalDeviceId && params[1] === adminId) {
                approvedDeviceUpdates.push(params);
                return { rows: [{ id: approvalDeviceId }] };
            }
            return { rows: [] };
        }
        if (sql.startsWith('update admin_push_login_challenges set status = $1')) {
            if (challenge && challenge.id === params[1]) challenge.status = params[0];
            return { rows: [] };
        }
        if (sql.startsWith('select challenges.user_id, challenges.auth_version, challenges.status')) {
            return {
                rows: challenge
                    && challenge.id === params[0]
                    && challenge.polling_token_hash === params[1]
                    && !challenge.consumed_at
                    ? [{
                        user_id: account.id,
                        auth_version: challenge.auth_version,
                        status: challenge.status,
                        email: account.email,
                        role: account.role,
                        active: account.active,
                        current_auth_version: account.auth_version,
                    }]
                    : [],
            };
        }
        if (sql.startsWith('update admin_push_login_challenges set consumed_at = now()')) {
            if (challenge && challenge.id === params[0]) challenge.consumed_at = true;
            return { rows: [] };
        }
        if (sql.startsWith('insert into security_logs')) {
            auditEvents.push({
                event: params[1],
                details: JSON.parse(params[2]),
            });
            return { rows: [] };
        }
        throw new Error(`Unexpected test SQL: ${sql}`);
    }

    Pool.prototype.query = fakeQuery;
    Pool.prototype.connect = async () => ({ query: fakeQuery, release() {} });
    Pool.prototype.end = async () => {};
    webPush.sendNotification = async (_subscription, payload) => {
        deliveredPayloads.push(JSON.parse(payload));
        return { statusCode: 201 };
    };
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
        webPush.sendNotification = previousMethods.sendNotification;
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const request = (path, body = {}) => fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            'Content-Type': 'application/json',
            'User-Agent': 'Android Chrome',
        },
        body: JSON.stringify(body),
    });

    const requested = await request('/auth/super-admin/push/request', { email: 'attacker@example.test' });
    assert.equal(requested.status, 200);
    const challengeResponse = await requested.json();
    assert.equal(challengeResponse.mode, 'push');
    assert.equal(deliveredPayloads.length, 1);
    assert.equal(deliveredPayloads[0].type, 'super-admin-login');
    assert.equal(deliveredPayloads[0].deviceId, approvalDeviceId);
    assert.equal(Object.hasOwn(deliveredPayloads[0], 'email'), false);

    const badPollingToken = await request('/auth/super-admin/push/status', {
        challengeId: challengeResponse.challengeId,
        pollingToken: 'invalid',
    });
    assert.deepEqual(await badPollingToken.json(), { status: 'expired' });

    const approved = await request('/auth/super-admin/push/decision', {
        challengeId: challengeResponse.challengeId,
        approvalToken: deliveredPayloads[0].approvalToken,
        deviceId: deliveredPayloads[0].deviceId,
        approved: true,
    });
    assert.deepEqual(await approved.json(), { status: 'approved' });
    assert.equal(approvedDeviceUpdates.length, 1);
    assert.equal(approvedDeviceUpdates[0][0], approvalDeviceId);
    assert.equal(approvedDeviceUpdates[0][1], adminId);
    assert.ok(approvedDeviceUpdates[0][2]);
    assert.equal(approvedDeviceUpdates[0][3], 'Android Chrome');

    const status = await request('/auth/super-admin/push/status', challengeResponse);
    assert.deepEqual(await status.json(), { status: 'approved' });
    const cookie = status.headers.get('set-cookie').split(';', 1)[0];
    const claims = jwt.verify(cookie.slice(`${COOKIE_NAME}=`.length), process.env.JWT_SECRET);
    assert.equal(claims.sub, adminId);
    assert.equal(claims.ver, account.auth_version);
    assert.equal(claims.mfa, true);
    const authenticatedSession = await fetch(`${baseUrl}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: cookie,
        },
    });
    assert.equal(authenticatedSession.status, 200);
    assert.equal((await authenticatedSession.json()).user.email, account.email);

    const replay = await request('/auth/super-admin/push/status', challengeResponse);
    assert.deepEqual(await replay.json(), { status: 'expired' });
    assert.deepEqual(
        auditEvents.map(({ event }) => event),
        ['auth.super_admin_push_approved', 'auth.super_admin_push_login_succeeded'],
    );
    const approvalAudit = auditEvents.find(({ event }) => event === 'auth.super_admin_push_approved');
    assert.deepEqual(approvalAudit.details, {
        deviceId: approvalDeviceId,
        ip: '127.0.0.1',
        userAgent: 'Android Chrome',
    });

    const legacyRequested = await request('/auth/super-admin/push/request', { email: 'attacker@example.test' });
    const legacyChallenge = await legacyRequested.json();
    const legacyApproved = await request('/auth/super-admin/push/decision', {
        challengeId: legacyChallenge.challengeId,
        approvalToken: deliveredPayloads[1].approvalToken,
        approved: true,
    });
    assert.deepEqual(await legacyApproved.json(), { status: 'approved' });
    assert.equal(approvedDeviceUpdates.length, 1);
});

test('trusted phone management reports registration details and prevents removing the last phone', async (t) => {
    const envKeys = [
        'ADMIN_ORIGIN',
        'ADMIN_TOTP_ENCRYPTION_KEY',
        'DATABASE_SSL',
        'DATABASE_URL',
        'JWT_SECRET',
    ];
    const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
    const previousMethods = {
        connect: Pool.prototype.connect,
        end: Pool.prototype.end,
        query: Pool.prototype.query,
    };
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const firstDeviceId = 'c0a80101-0000-4000-8000-000000000002';
    const secondDeviceId = 'c0a80101-0000-4000-8000-000000000003';
    const account = {
        id: adminId,
        email: 'owner@example.test',
        role: 'super_admin',
        auth_version: 1,
        email_verification_required: false,
        password_set: true,
        totp_enabled_at: new Date(),
    };
    const devices = [
        {
            id: firstDeviceId,
            createdAt: '2026-12-01T10:00:00.000Z',
            registeredAt: '2026-12-02T10:00:00.000Z',
            registeredIp: '192.0.2.1',
            registeredUserAgent: 'Android Chrome',
        },
        {
            id: secondDeviceId,
            createdAt: '2026-12-03T10:00:00.000Z',
            registeredAt: '2026-12-03T10:00:00.000Z',
            registeredIp: '192.0.2.2',
            registeredUserAgent: 'Android Firefox',
        },
    ];
    const auditEvents = [];

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_TOTP_ENCRYPTION_KEY = 'test-totp-encryption-key-with-at-least-32-bytes';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version')) return { rows: [account] };
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{ label: 'Super Admin', description: '', permissions: [] }] };
        }
        if (sql.startsWith('select id, created_at as "createdat"')) {
            return { rows: devices.map(({ id, createdAt, registeredAt, registeredIp, registeredUserAgent }) => ({
                id,
                createdAt,
                registeredAt,
                registeredIp,
                registeredUserAgent,
            })) };
        }
        if (sql.startsWith('select id from admin_users') && sql.includes('for update')) {
            return { rows: [{ id: adminId }] };
        }
        if (sql.startsWith('select id from admin_push_subscriptions') && sql.includes('for update')) {
            return { rows: devices.map(({ id }) => ({ id })) };
        }
        if (sql.startsWith('delete from admin_push_subscriptions')) {
            const index = devices.findIndex((device) => device.id === params[0] && adminId === params[1]);
            if (index !== -1) devices.splice(index, 1);
            return { rows: [] };
        }
        if (sql.startsWith('insert into admin_push_subscriptions')) {
            devices.push({
                id: params[0],
                registeredIp: params[4],
                registeredUserAgent: params[5],
            });
            return { rows: [] };
        }
        if (sql.startsWith('select id from admin_push_subscriptions where user_id = $1')) {
            return { rows: [] };
        }
        if (sql.startsWith('select count(*)::integer as count from admin_push_subscriptions')) {
            return { rows: [{ count: devices.length }] };
        }
        if (sql.startsWith('insert into security_logs')) {
            auditEvents.push({
                event: params[1],
                details: JSON.parse(params[2]),
            });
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

    const token = jwt.sign(
        { sub: adminId, ver: account.auth_version, mfa: true },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', issuer: 'hanvika-admin', expiresIn: '1h' },
    );
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const request = (path, method = 'GET', body) => fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'Android Chrome',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const listed = await request('/auth/super-admin/push/devices');
    assert.deepEqual((await listed.json()).devices.map((device) => device.registeredIp), ['192.0.2.1', '192.0.2.2']);

    const removed = await request(`/auth/super-admin/push/devices/${firstDeviceId}`, 'DELETE');
    assert.deepEqual(await removed.json(), { count: 1 });
    assert.equal(devices.length, 1);

    const rejected = await request(`/auth/super-admin/push/devices/${secondDeviceId}`, 'DELETE');
    assert.equal(rejected.status, 409);
    assert.deepEqual(await rejected.json(), {
        error: 'Register another trusted phone before removing the last one.',
    });
    assert.equal(devices.length, 1);

    const registrationKeys = crypto.createECDH('prime256v1');
    registrationKeys.generateKeys();
    const subscription = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/new-test-endpoint',
        expirationTime: null,
        keys: {
            p256dh: registrationKeys.getPublicKey('base64url'),
            auth: Buffer.alloc(16, 2).toString('base64url'),
        },
    };
    const registered = await request('/auth/super-admin/push/devices', 'POST', { subscription });
    assert.equal(registered.status, 201);
    const registrationAudit = auditEvents.find(({ event }) => event === 'auth.super_admin_push_device_registered');
    assert.deepEqual(registrationAudit.details, {
        deviceId: devices[1].id,
        ip: '127.0.0.1',
        userAgent: 'Android Chrome',
    });
    assert.deepEqual(
        auditEvents.map(({ event }) => event),
        ['auth.super_admin_push_device_removed', 'auth.super_admin_push_device_registered'],
    );
});
