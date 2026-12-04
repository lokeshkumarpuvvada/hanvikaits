const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { BUILTIN_ROLES } = require('../src/admin/roles');
const { COOKIE_NAME, hashAdminLoginToken } = require('../src/admin/security');

test('Admin sign-in links are generic, single-use, and do not alter stored passwords', async (t) => {
    const previousEnv = {
        ADMIN_EMAIL_PROVIDER: process.env.ADMIN_EMAIL_PROVIDER,
        ADMIN_ORIGIN: process.env.ADMIN_ORIGIN,
        DATABASE_SSL: process.env.DATABASE_SSL,
        DATABASE_URL: process.env.DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET,
        NODE_ENV: process.env.NODE_ENV,
        SMTP_FROM: process.env.SMTP_FROM,
        SMTP_HOST: process.env.SMTP_HOST,
        SMTP_PASSWORD: process.env.SMTP_PASSWORD,
        SMTP_PORT: process.env.SMTP_PORT,
        SMTP_SECURE: process.env.SMTP_SECURE,
        SMTP_USER: process.env.SMTP_USER,
    };
    const previousMethods = {
        connect: Pool.prototype.connect,
        end: Pool.prototype.end,
        query: Pool.prototype.query,
        createTransport: nodemailer.createTransport,
    };
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const storedPasswordHash = 'existing-password-hash';
    const account = {
        id: adminId,
        email: 'admin@example.test',
        role: 'admin',
        active: true,
        auth_version: 0,
        email_verified_at: null,
        email_verification_required: true,
        password_hash: storedPasswordHash,
    };
    const role = BUILTIN_ROLES.find((candidate) => candidate.name === account.role);
    const loginLinks = [];
    const pageClients = [];
    const auditEvents = [];
    const sentMessages = [];

    process.env.ADMIN_EMAIL_PROVIDER = 'smtp';
    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    process.env.NODE_ENV = 'test';
    process.env.SMTP_FROM = 'Hanvika Admin <admin@example.test>';
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_PASSWORD = 'test-password';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    process.env.SMTP_USER = 'admin@example.test';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role from admin_users where email = $1 and active = true')) {
            return {
                rows: account.active && account.email === params[0]
                    ? [{ id: account.id, email: account.email, role: account.role }]
                    : [],
            };
        }
        if (sql.startsWith('select id from admin_users where id = $1 and active = true for update')) {
            return { rows: account.active && account.id === params[0] ? [{ id: account.id }] : [] };
        }
        if (sql.startsWith('select count(*)::int as count from admin_login_links')) {
            return { rows: [{ count: loginLinks.filter((link) => link.user_id === params[0]).length }] };
        }
        if (sql.startsWith('update admin_login_links set consumed_at = now() where user_id = $1')) {
            loginLinks.forEach((link) => {
                if (link.user_id === params[0] && !link.consumed) link.consumed = true;
            });
            return { rows: [] };
        }
        if (sql.startsWith('insert into admin_login_links')) {
            const link = {
                id: `admin-login-${loginLinks.length + 1}`,
                user_id: params[0],
                token_hash: params[1],
                consumed: false,
            };
            loginLinks.push(link);
            return { rows: [{ id: link.id }] };
        }
        if (sql.startsWith('insert into security_logs')) {
            auditEvents.push({ actorId: params[0], event: params[1], details: params[2] || '{}' });
            return { rows: [] };
        }
        if (sql.startsWith('select link.id, link.user_id from admin_login_links as link')) {
            const link = loginLinks.find((candidate) => (
                candidate.token_hash === params[0] && !candidate.consumed
            ));
            return {
                rows: link && account.active && account.role !== 'super_admin'
                    ? [{ id: link.id, user_id: link.user_id }]
                    : [],
            };
        }
        if (sql.startsWith('select id, email, role, auth_version from admin_users')) {
            return {
                rows: account.active && account.id === params[0]
                    ? [{
                        id: account.id,
                        email: account.email,
                        role: account.role,
                        auth_version: account.auth_version,
                    }]
                    : [],
            };
        }
        if (sql.startsWith('select id from admin_login_links where id = $1 and user_id = $2')) {
            const link = loginLinks.find((candidate) => (
                candidate.id === params[0]
                && candidate.user_id === params[1]
                && candidate.token_hash === params[2]
                && !candidate.consumed
            ));
            return { rows: link ? [{ id: link.id }] : [] };
        }
        if (sql.startsWith('update admin_login_links set consumed_at = now() where id = $1 and user_id = $2')) {
            const link = loginLinks.find((candidate) => (
                candidate.id === params[0]
                && candidate.user_id === params[1]
                && candidate.token_hash === params[2]
                && !candidate.consumed
            ));
            if (!link) return { rows: [] };
            link.consumed = true;
            return { rows: [{ id: link.id }] };
        }
        if (sql.startsWith('update admin_users set email_verified_at = coalesce')) {
            account.email_verified_at = account.email_verified_at || new Date();
            account.email_verification_required = false;
            return { rows: [{
                id: account.id,
                email: account.email,
                role: account.role,
                active: account.active,
                auth_version: account.auth_version,
                email_verified_at: account.email_verified_at,
                email_verification_required: account.email_verification_required,
            }] };
        }
        if (sql.startsWith('select permissions from admin_roles where name = $1')) {
            return { rows: role ? [{ permissions: role.permissions }] : [] };
        }
        if (sql.startsWith('insert into page_clients')) {
            pageClients.push({ email: params[0], adminUserId: params[1] });
            return { rows: [] };
        }
        throw new Error(`Unexpected test SQL: ${sql}`);
    }

    Pool.prototype.query = fakeQuery;
    Pool.prototype.connect = async () => ({ query: fakeQuery, release() {} });
    Pool.prototype.end = async () => {};
    nodemailer.createTransport = () => ({
        sendMail: async (message) => { sentMessages.push(message); },
    });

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
        nodemailer.createTransport = previousMethods.createTransport;
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const request = (path, body) => fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });

    const unknownRequest = await request('/auth/request-link', { email: 'unknown@example.test' });
    assert.equal(unknownRequest.status, 202);
    const genericResponse = await unknownRequest.json();
    assert.equal(sentMessages.length, 0);

    const linkRequest = await request('/auth/request-link', { email: account.email });
    assert.equal(linkRequest.status, 202);
    assert.deepEqual(await linkRequest.json(), genericResponse);
    assert.equal(sentMessages.length, 1);
    assert.match(sentMessages[0].subject, /Admin Panel link/i);
    assert.match(sentMessages[0].html, /Access Admin Panel/);
    assert.match(sentMessages[0].text, /expires in 10 minutes/i);

    const loginUrl = new URL(sentMessages[0].text.match(/https?:\/\/\S+/)[0]);
    assert.equal(loginUrl.pathname, '/verify-login');
    const token = new URLSearchParams(loginUrl.hash.slice(1)).get('token');
    assert.ok(token);
    assert.notEqual(loginLinks[0].token_hash, token);
    assert.equal(loginLinks[0].token_hash, hashAdminLoginToken(token));

    const login = await request('/auth/verify-link', { token });
    assert.equal(login.status, 200, await login.clone().text());
    assert.equal(account.email_verification_required, false);
    assert.ok(account.email_verified_at);
    assert.deepEqual(pageClients, [{ email: account.email, adminUserId: account.id }]);
    assert.equal(account.password_hash, storedPasswordHash);
    assert.deepEqual(auditEvents.map((entry) => entry.event), [
        'auth.login_link_requested',
        'auth.login_link_succeeded',
    ]);

    const cookie = login.headers.get('set-cookie').split(';', 1)[0];
    const sessionToken = cookie.slice(`${COOKIE_NAME}=`.length);
    assert.equal(jwt.verify(sessionToken, process.env.JWT_SECRET).sub, account.id);
    const reusedLink = await request('/auth/verify-link', { token });
    assert.equal(reusedLink.status, 401);

    account.role = 'super_admin';
    const sentCount = sentMessages.length;
    const superAdminLinkRequest = await request('/auth/request-link', { email: account.email });
    assert.equal(superAdminLinkRequest.status, 202);
    assert.equal(sentMessages.length, sentCount);
    const legacyLinkToken = 'b'.repeat(40);
    loginLinks.push({
        id: 'legacy-super-admin-link',
        user_id: account.id,
        token_hash: hashAdminLoginToken(legacyLinkToken),
        consumed: false,
    });
    const superAdminLinkLogin = await request('/auth/verify-link', { token: legacyLinkToken });
    assert.equal(superAdminLinkLogin.status, 401);
});
