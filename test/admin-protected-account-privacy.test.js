const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { COOKIE_NAME } = require('../src/admin/security');

test('protected Super Admin details are hidden from other Admin API responses', async (t) => {
    const previousEnv = {
        ADMIN_ORIGIN: process.env.ADMIN_ORIGIN,
        ADMIN_SUPER_ADMIN_EMAIL: process.env.ADMIN_SUPER_ADMIN_EMAIL,
        DATABASE_SSL: process.env.DATABASE_SSL,
        DATABASE_URL: process.env.DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET,
    };
    const previousMethods = {
        connect: Pool.prototype.connect,
        end: Pool.prototype.end,
        query: Pool.prototype.query,
    };
    const protectedEmail = 'owner@example.test';
    const protectedId = 'c0a80101-0000-4000-8000-000000000001';
    const otherSuperAdminId = 'c0a80101-0000-4000-8000-000000000002';
    const managerId = 'c0a80101-0000-4000-8000-000000000003';
    const users = new Map([
        [protectedId, {
            id: protectedId,
            email: protectedEmail,
            role: 'super_admin',
            active: true,
            auth_version: 0,
            email_verified_at: new Date(0),
            totp_enabled_at: new Date(0),
        }],
        [otherSuperAdminId, {
            id: otherSuperAdminId,
            email: 'legacy-super-admin@example.test',
            role: 'super_admin',
            active: true,
            auth_version: 0,
            email_verified_at: new Date(0),
            totp_enabled_at: new Date(0),
        }],
        [managerId, {
            id: managerId,
            email: 'manager@example.test',
            role: 'team_manager',
            active: true,
            auth_version: 0,
            email_verified_at: new Date(0),
            totp_enabled_at: null,
        }],
    ]);
    const permissions = {
        super_admin: ['users.manage', 'logs.view'],
        team_manager: ['users.manage', 'logs.view'],
    };
    const pageClientRows = [
        {
            id: 'protected-client',
            email: protectedEmail,
            active: true,
            adminUserId: protectedId,
            adminRole: 'super_admin',
            adminActive: true,
            emailVerifiedAt: new Date(0),
            adminPermissions: ['pages.view'],
        },
        {
            id: 'legacy-super-admin-client',
            email: 'legacy-super-admin@example.test',
            active: true,
            adminUserId: otherSuperAdminId,
            adminRole: 'super_admin',
            adminActive: true,
            emailVerifiedAt: new Date(0),
            adminPermissions: ['pages.view'],
        },
        {
            id: 'manager-client',
            email: 'manager@example.test',
            active: true,
            adminUserId: managerId,
            adminRole: 'team_manager',
            adminActive: true,
            emailVerifiedAt: new Date(0),
            adminPermissions: ['pages.view'],
        },
    ];
    const auditRows = [
        {
            id: 'protected-event',
            event: 'auth.super_admin_login_succeeded',
            details: { email: protectedEmail },
            created_at: new Date(0),
            actor_email: protectedEmail,
            actor_role: 'super_admin',
        },
        {
            id: 'manager-event',
            event: 'user.invitation_requested',
            details: { email: protectedEmail },
            created_at: new Date(0),
            actor_email: 'manager@example.test',
            actor_role: 'team_manager',
        },
        {
            id: 'protected-push-event',
            event: 'auth.super_admin_push_approved',
            details: {
                deviceId: 'trusted-device-id',
                ip: '10.27.5.132',
                userAgent: 'Android Chrome',
            },
            created_at: new Date(0),
            actor_email: protectedEmail,
            actor_role: 'super_admin',
        },
    ];

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = protectedEmail;
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            const user = users.get(params[0]);
            return { rows: user ? [{ ...user, password_set: false }] : [] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{
                label: params[0] === 'super_admin' ? 'Super administrator' : 'Team manager',
                description: '',
                permissions: permissions[params[0]],
            }] };
        }
        if (sql.startsWith('select id, email, role, active, email_verified_at as "emailverifiedat"')) {
            assert.match(sql, /where \$1::boolean or/);
            assert.equal(params[1], protectedEmail);
            const showProtected = params[0];
            return {
                rows: [...users.values()]
                    .filter((user) => showProtected
                        || (user.role !== 'super_admin' && user.email.toLowerCase() !== protectedEmail))
                    .map((user) => ({
                        id: user.id,
                        email: user.email,
                        role: user.role,
                        active: user.active,
                        emailVerifiedAt: user.email_verified_at,
                        emailVerificationRequired: false,
                        created_at: new Date(0),
                    })),
            };
        }
        if (sql.startsWith('select clients.id, clients.email, clients.active')) {
            assert.match(sql, /where \$1::boolean or/);
            assert.equal(params[1], protectedEmail);
            const showProtected = params[0];
            return {
                rows: pageClientRows.filter((row) => showProtected
                    || (row.adminRole !== 'super_admin' && row.email.toLowerCase() !== protectedEmail)),
            };
        }
        if (sql.startsWith('select logs.id, logs.event, logs.details, logs.created_at')) {
            assert.match(sql, /case when \$1::boolean or/);
            assert.equal(params[1], protectedEmail);
            const showProtected = params[0];
            return {
                rows: auditRows.map((row) => ({
                    id: row.id,
                    event: row.event,
                    details: row.details,
                    created_at: row.created_at,
                    actor_email: showProtected
                        || (row.actor_role !== 'super_admin'
                            && row.actor_email.toLowerCase() !== protectedEmail)
                        ? row.actor_email
                        : null,
                })),
            };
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

    const makeToken = (id) => jwt.sign({ sub: id, ver: 0, mfa: true }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const request = (id, path) => fetch(`${baseUrl}${path}`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${makeToken(id)}`,
        },
    });

    const anonymousSessionResponse = await fetch(`${baseUrl}/auth/me`, {
        headers: { Origin: process.env.ADMIN_ORIGIN },
    });
    assert.equal(anonymousSessionResponse.status, 200);
    assert.deepEqual(await anonymousSessionResponse.json(), { user: null });

    const hiddenUsersResponse = await request(managerId, '/users');
    assert.equal(hiddenUsersResponse.status, 403);

    const hiddenClientsResponse = await request(managerId, '/page-clients');
    assert.equal(hiddenClientsResponse.status, 403);

    const hiddenLogsResponse = await request(managerId, '/logs');
    assert.equal(hiddenLogsResponse.status, 200);
    const hiddenLogs = await hiddenLogsResponse.json();
    assert.equal(hiddenLogs.logs[0].actor_email, null);
    assert.equal(hiddenLogs.logs[1].details.email, '[redacted]');
    const hiddenPushLog = hiddenLogs.logs.find((log) => log.event === 'auth.super_admin_push_approved');
    assert.deepEqual(hiddenPushLog.details, {});
    assert.equal(JSON.stringify(hiddenLogs).includes('10.27.5.132'), false);
    assert.equal(JSON.stringify(hiddenLogs).includes('Android Chrome'), false);
    assert.equal(JSON.stringify(hiddenLogs).includes(protectedEmail), false);

    const ownerUsersResponse = await request(protectedId, '/users');
    assert.equal(ownerUsersResponse.status, 200);
    const ownerUsers = await ownerUsersResponse.json();
    assert.equal(ownerUsers.users.some((user) => user.email === protectedEmail), true);

    const ownerLogsResponse = await request(protectedId, '/logs');
    assert.equal(ownerLogsResponse.status, 200);
    const ownerLogs = await ownerLogsResponse.json();
    assert.equal(ownerLogs.logs[0].actor_email, protectedEmail);
    assert.equal(ownerLogs.logs[0].details.email, protectedEmail);
    const ownerPushLog = ownerLogs.logs.find((log) => log.event === 'auth.super_admin_push_approved');
    assert.equal(ownerPushLog.details.ip, '10.27.5.132');
    assert.equal(ownerPushLog.details.userAgent, 'Android Chrome');
});
