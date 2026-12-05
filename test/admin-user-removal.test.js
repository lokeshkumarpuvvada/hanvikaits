const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { COOKIE_NAME } = require('../src/admin/security');

test('team account deletion is audited and Super Admin accounts cannot be changed or removed', async (t) => {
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
    const actorId = 'c0a80101-0000-4000-8000-000000000001';
    const regularId = 'c0a80101-0000-4000-8000-000000000002';
    const secondSuperAdminId = 'c0a80101-0000-4000-8000-000000000003';
    const sessionTestId = 'c0a80101-0000-4000-8000-000000000004';
    const users = new Map([
        [actorId, { id: actorId, email: 'owner@example.test', role: 'super_admin', active: true, auth_version: 0, email_verified_at: new Date(0), password_set: true, totp_enabled_at: new Date(0) }],
        [regularId, { id: regularId, email: 'member@example.test', role: 'editor', active: true, auth_version: 0, email_verified_at: new Date(0) }],
        [secondSuperAdminId, { id: secondSuperAdminId, email: 'admin@example.test', role: 'super_admin', active: true, auth_version: 0, email_verified_at: new Date(0) }],
        [sessionTestId, { id: sessionTestId, email: 'session-test@example.test', role: 'editor', active: true, auth_version: 0, email_verified_at: new Date(0) }],
    ]);
    const auditEvents = [];

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = 'owner@example.test';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            const user = users.get(params[0]);
            return { rows: user?.active ? [{
                ...user,
                password_set: Boolean(user.password_hash || user.password_set),
                totp_enabled_at: user.totp_enabled_at || null,
            }] : [] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            const role = params[0] === 'super_admin'
                ? { label: 'Super administrator', description: 'Full access.', permissions: ['users.manage'] }
                : { label: 'Editor', description: 'Edit content.', permissions: [] };
            return { rows: [role] };
        }
        if (sql.startsWith('select name from admin_roles where name = $1')) {
            return { rows: [{ name: params[0] }] };
        }
        if (sql.startsWith('select permissions from admin_roles where name = $1')) {
            return { rows: [{ permissions: [] }] };
        }
        if (sql.startsWith('select id, email, role, active from admin_users where id = $1 for update')) {
            const user = users.get(params[0]);
            return { rows: user ? [{ ...user }] : [] };
        }
        if (sql.startsWith('select id, email, role, active, email_verified_at from admin_users where id = $1 for update')) {
            const user = users.get(params[0]);
            return { rows: user ? [{ ...user }] : [] };
        }
        if (sql.startsWith('update admin_users set role = $1, active = $2')) {
            const [role, active, id] = params;
            const user = users.get(id);
            if (!user) return { rows: [] };
            if (user.role !== role || user.active !== active) user.auth_version += 1;
            user.role = role;
            user.active = active;
            return { rows: [{ ...user, created_at: new Date(0) }] };
        }
        if (sql.startsWith('update page_clients set active = case when $2 then active else false end')) return { rows: [] };
        if (sql.startsWith('update page_client_login_otps set consumed_at = now()')) return { rows: [] };
        if (sql.startsWith('update page_client_login_links set consumed_at = now()')) return { rows: [] };
        if (sql.startsWith('update page_clients set active = false, admin_user_id = null')) return { rows: [] };
        if (sql.startsWith('delete from admin_users where id = $1')) {
            users.delete(params[0]);
            return { rows: [] };
        }
        if (sql.startsWith('insert into security_logs')) {
            auditEvents.push({ actorId: params[0], event: params[1], details: JSON.parse(params[2]) });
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

    const token = jwt.sign({ sub: actorId, ver: 0, mfa: true }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin/users`;
    const legacyToken = jwt.sign({ sub: actorId, ver: 0 }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const legacySession = await fetch(`${baseUrl.replace('/users', '')}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${legacyToken}`,
        },
    });
    assert.equal(legacySession.status, 403);

    const forbiddenAssignment = await fetch(baseUrl, {
        method: 'POST',
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: 'other@example.test', role: 'super_admin' }),
    });
    assert.equal(forbiddenAssignment.status, 403);

    const request = (id, method = 'DELETE', body) => fetch(`${baseUrl}/${id}`, {
        method,
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

    const removedMember = await request(regularId);
    assert.equal(removedMember.status, 204);
    assert.equal(users.has(regularId), false);
    assert.deepEqual(auditEvents[0], {
        actorId,
        event: 'user.deleted',
        details: { userId: regularId, role: 'editor' },
    });

    const removedSuperAdmin = await request(secondSuperAdminId);
    assert.equal(removedSuperAdmin.status, 409);
    assert.equal(users.has(secondSuperAdminId), true);

    const demotedSuperAdmin = await request(secondSuperAdminId, 'PATCH', { role: 'admin' });
    assert.equal(demotedSuperAdmin.status, 409);
    assert.equal(users.get(secondSuperAdminId).role, 'super_admin');

    const selfRemoval = await request(actorId);
    assert.equal(selfRemoval.status, 400);
    assert.equal(users.has(actorId), true);

    const sessionToken = jwt.sign({ sub: sessionTestId, ver: 0 }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const adminBaseUrl = baseUrl.replace('/users', '');
    const sessionBeforeDisable = await fetch(`${adminBaseUrl}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${sessionToken}`,
        },
    });
    assert.equal(sessionBeforeDisable.status, 200);

    const disabled = await request(sessionTestId, 'PATCH', { active: false });
    assert.equal(disabled.status, 200);
    const reactivated = await request(sessionTestId, 'PATCH', { active: true });
    assert.equal(reactivated.status, 200);
    assert.equal(users.get(sessionTestId).auth_version, 2);
    const staleSessionAfterReactivation = await fetch(`${adminBaseUrl}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${sessionToken}`,
        },
    });
    assert.equal(staleSessionAfterReactivation.status, 401);
});
