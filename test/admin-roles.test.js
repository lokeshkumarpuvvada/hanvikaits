const assert = require('node:assert/strict');
const { once } = require('node:events');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { requirePermissions } = require('../src/admin/middleware');
const { COOKIE_NAME } = require('../src/admin/security');
const {
    BUILTIN_ROLES,
    normalizeRoleData,
    SUPER_ADMIN_ONLY_PERMISSIONS,
} = require('../src/admin/roles');

test('role definitions accept custom names and permissions while rejecting invalid grants', () => {
    const role = normalizeRoleData({
        name: 'content_reviewer',
        label: 'Content reviewer',
        description: 'Can review published pages.',
        permissions: ['dashboard.view', 'pages.view'],
    });

    assert.deepEqual(role, {
        name: 'content_reviewer',
        label: 'Content reviewer',
        description: 'Can review published pages.',
        permissions: ['dashboard.view', 'pages.view'],
    });
    for (const permission of SUPER_ADMIN_ONLY_PERMISSIONS) {
        assert.throws(() => normalizeRoleData({
            name: 'restricted_role',
            label: 'Restricted role',
            permissions: [permission],
        }), /reserved for the protected Super Admin/i);
    }
    assert.throws(() => normalizeRoleData({
        name: 'unsafe role',
        label: 'Invalid role',
        permissions: [],
    }), /role name/i);
    assert.throws(() => normalizeRoleData({
        name: 'reviewer',
        label: 'Reviewer',
        permissions: ['roles.manage', 'unknown.permission'],
    }), /valid, unique permissions/i);
    assert.throws(() => normalizeRoleData({}, { partial: true }), /at least one role field/i);
});

test('built-in roles retain distinct default access', () => {
    const roles = Object.fromEntries(BUILTIN_ROLES.map((role) => [role.name, role.permissions]));
    assert.ok(roles.super_admin.includes('roles.manage'));
    assert.ok(roles.super_admin.includes('integrations.manage'));
    assert.ok(roles.super_admin.includes('pages.files.manage'));
    assert.ok(roles.editor.includes('content.edit'));
    assert.ok(!roles.viewer.includes('content.edit'));
    assert.ok(!roles.admin.includes('users.manage'));
    assert.ok(!roles.admin.includes('pages.files.manage'));
    assert.ok(!roles.editor.includes('integrations.manage'));
    for (const permission of SUPER_ADMIN_ONLY_PERMISSIONS) {
        assert.ok(roles.super_admin.includes(permission));
        assert.ok(!roles.admin.includes(permission));
        assert.ok(!roles.editor.includes(permission));
        assert.ok(!roles.viewer.includes(permission));
    }
});

test('permission middleware authorizes custom grants and denies missing permissions', () => {
    let nextCalled = false;
    let responseStatus;
    const response = {
        status(status) {
            responseStatus = status;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };

    requirePermissions('pages.edit')(
        { adminUser: { permissions: ['pages.view', 'pages.edit'] } },
        response,
        () => { nextCalled = true; },
    );
    assert.equal(nextCalled, true);

    nextCalled = false;
    requirePermissions('pages.view', 'pages.files.manage')(
        { adminUser: { role: 'editor', permissions: ['pages.files.manage'] } },
        response,
        () => { nextCalled = true; },
    );
    assert.equal(nextCalled, false);
    assert.equal(responseStatus, 403);

    nextCalled = false;
    requirePermissions('pages.files.manage')(
        { adminUser: { role: 'super_admin', permissions: ['pages.files.manage'] } },
        response,
        () => { nextCalled = true; },
    );
    assert.equal(nextCalled, true);

    nextCalled = false;
    requirePermissions('users.manage')(
        { adminUser: { permissions: ['pages.edit'] } },
        response,
        () => { nextCalled = true; },
    );
    assert.equal(nextCalled, false);
    assert.equal(responseStatus, 403);
    assert.match(response.body.error, /not permitted/i);
});

test('role endpoints provide custom CRUD and enforce role permissions and assignment safeguards', async (t) => {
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
    const account = {
        id: adminId,
        email: 'roles@example.test',
        role: 'super_admin',
        active: true,
        auth_version: 0,
        email_verified_at: new Date(0),
    };
    const roles = new Map([
        ['super_admin', { name: 'super_admin', label: 'Super administrator', description: 'Full access.', permissions: ['roles.manage', 'users.manage'], built_in: true }],
        ['admin', { name: 'admin', label: 'Administrator', description: 'Manage content.', permissions: [], built_in: true }],
        ['reviewer', { name: 'reviewer', label: 'Reviewer', description: 'Review access.', permissions: ['roles.manage', 'users.manage'], built_in: false }],
    ]);

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            return { rows: [{ ...account, password_set: false, totp_enabled_at: new Date() }] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            const role = roles.get(params[0]);
            return { rows: role ? [{
                label: role.label,
                description: role.description,
                permissions: role.permissions,
            }] : [] };
        }
        if (sql.startsWith('select name, label, description, permissions, built_in, created_at, updated_at from admin_roles')) {
            return { rows: [...roles.values()].map((role) => ({
                ...role,
                created_at: new Date(0),
                updated_at: new Date(0),
            })) };
        }
        if (sql.startsWith('insert into admin_roles')) {
            if (roles.has(params[0])) {
                const error = new Error('Duplicate role');
                error.code = '23505';
                throw error;
            }
            const role = {
                name: params[0],
                label: params[1],
                description: params[2],
                permissions: params[3],
                built_in: false,
                created_at: new Date(0),
                updated_at: new Date(0),
            };
            roles.set(role.name, role);
            return { rows: [role] };
        }
        if (sql.startsWith('select name, label, description, permissions, built_in from admin_roles where name = $1 for update')) {
            const role = roles.get(params[0]);
            return { rows: role ? [{ ...role }] : [] };
        }
        if (sql.startsWith('update admin_roles set name = $1')) {
            const [, , , , previousName] = params;
            const role = roles.get(previousName);
            if (roles.has(params[0]) && params[0] !== previousName) {
                const error = new Error('Duplicate role');
                error.code = '23505';
                throw error;
            }
            roles.delete(previousName);
            Object.assign(role, {
                name: params[0],
                label: params[1],
                description: params[2],
                permissions: params[3],
                updated_at: new Date(0),
            });
            roles.set(role.name, role);
            return { rows: [{ ...role }] };
        }
        if (sql.startsWith('select name, built_in from admin_roles where name = $1 for update')) {
            const role = roles.get(params[0]);
            return { rows: role ? [{ name: role.name, built_in: role.built_in }] : [] };
        }
        if (sql.startsWith('select 1 from admin_users where role = $1 limit 1')) {
            return { rows: params[0] === 'reviewer' ? [{ '?column?': 1 }] : [] };
        }
        if (sql.startsWith('delete from admin_roles')) {
            roles.delete(params[0]);
            return { rows: [] };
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
    const request = (method, path, body) => fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

    account.role = 'reviewer';
    const ordinaryUser = await request('GET', '/auth/me');
    assert.deepEqual((await ordinaryUser.json()).user.permissions, []);
    account.role = 'super_admin';

    const listing = await request('GET', '/roles');
    assert.equal(listing.status, 200);
    const listingBody = await listing.json();
    assert.ok(listingBody.permissionCatalog.some((permission) => permission.id === 'pages.edit'));
    assert.ok(!listingBody.permissionCatalog.some((permission) => (
        SUPER_ADMIN_ONLY_PERMISSIONS.includes(permission.id)
    )));

    const forbiddenLogs = await request('GET', '/logs');
    assert.equal(forbiddenLogs.status, 403);

    const createdResponse = await request('POST', '/roles', {
        name: 'content_reviewer',
        label: 'Content reviewer',
        description: 'Review pages only.',
        permissions: ['pages.view'],
    });
    assert.equal(createdResponse.status, 201);

    const restrictedRole = await request('POST', '/roles', {
        name: 'privileged_role',
        label: 'Privileged role',
        description: 'Should not be assignable.',
        permissions: ['backups.manage'],
    });
    assert.equal(restrictedRole.status, 400);
    assert.match((await restrictedRole.json()).error, /reserved for the protected Super Admin/i);

    const updatedResponse = await request('PATCH', '/roles/content_reviewer', {
        name: 'page_auditor',
        label: 'Page auditor',
        description: 'Review pages and audit events.',
        permissions: ['pages.view', 'logs.view'],
    });
    assert.equal(updatedResponse.status, 200);
    assert.equal((await updatedResponse.json()).role.name, 'page_auditor');

    const protectedBuiltin = await request('DELETE', '/roles/admin');
    assert.equal(protectedBuiltin.status, 409);

    const assignedRole = await request('DELETE', '/roles/reviewer');
    assert.equal(assignedRole.status, 409);

    const deletedRole = await request('DELETE', '/roles/page_auditor');
    assert.equal(deletedRole.status, 200);
    assert.equal((await deletedRole.json()).deleted, 'page_auditor');
});
