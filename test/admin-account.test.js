const assert = require('node:assert/strict');
const { once } = require('node:events');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { COOKIE_NAME, hashEmailChangeCode, hashPassword, verifyPassword } = require('../src/admin/security');

test('authenticated admins can securely update their password and verified email', async (t) => {
    const previousEnv = {
        ADMIN_EMAIL_PROVIDER: process.env.ADMIN_EMAIL_PROVIDER,
        ADMIN_ORIGIN: process.env.ADMIN_ORIGIN,
        ADMIN_SUPER_ADMIN_EMAIL: process.env.ADMIN_SUPER_ADMIN_EMAIL,
        DATABASE_SSL: process.env.DATABASE_SSL,
        DATABASE_URL: process.env.DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET,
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
    const account = {
        id: adminId,
        email: 'admin@example.com',
        role: 'admin',
        active: true,
        auth_version: 0,
        email_verified_at: new Date(0),
        password_hash: await hashPassword('initial-admin-password'),
    };
    const emailChallenges = [];
    const sentMessages = [];
    const auditEvents = [];

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = 'owner@example.test';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    process.env.ADMIN_EMAIL_PROVIDER = 'smtp';
    process.env.SMTP_FROM = 'Hanvika Admin <admin@example.com>';
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_PASSWORD = 'test-password';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    process.env.SMTP_USER = 'admin@example.com';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, password_hash from admin_users')
            || sql.startsWith('select id, email, role, password_hash, auth_version, email_verified_at, email_verification_required from admin_users')
            || sql.startsWith('select id, email, password_hash from admin_users')) {
            return { rows: [account.active ? { ...account } : null].filter(Boolean) };
        }
        if (sql.startsWith('select id, email, role from admin_users')) {
            return { rows: [account.active ? {
                id: account.id,
                email: account.email,
                role: account.role,
                auth_version: account.auth_version,
            } : null].filter(Boolean) };
        }
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            return { rows: [account.active ? {
                id: account.id,
                email: account.email,
                role: account.role,
                auth_version: account.auth_version,
                email_verified_at: account.email_verified_at,
                password_set: Boolean(account.password_hash),
                totp_enabled_at: account.totp_enabled_at || null,
            } : null].filter(Boolean) };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{
                label: 'Super administrator',
                description: 'Full access, including user and role management.',
                permissions: ['*'],
            }] };
        }
        if (sql.startsWith('select id from admin_users where email = $1')) {
            const duplicate = account.email === params[0] && account.id !== params[1];
            return { rows: duplicate ? [{ id: account.id }] : [] };
        }
        if (sql.startsWith('select count(*)::int as count from admin_email_change_otps')) {
            return { rows: [{ count: emailChallenges.length }] };
        }
        if (sql.startsWith('update admin_email_change_otps set consumed_at = now() where user_id = $1')) {
            emailChallenges.forEach((challenge) => { challenge.consumed = true; });
            return { rows: [] };
        }
        if (sql.startsWith('insert into admin_email_change_otps')) {
            const challenge = {
                id: `challenge-${emailChallenges.length + 1}`,
                user_id: params[0],
                target_email: params[1],
                code_hash: params[2],
                attempts: 0,
                consumed: false,
            };
            emailChallenges.push(challenge);
            return { rows: [{ id: challenge.id }] };
        }
        if (sql.startsWith('select id, code_hash from admin_email_change_otps')) {
            const challenge = emailChallenges.find((candidate) => (
                candidate.user_id === params[0]
                && candidate.target_email === params[1]
                && !candidate.consumed
                && candidate.attempts < 5
            ));
            return { rows: challenge ? [{ id: challenge.id, code_hash: challenge.code_hash }] : [] };
        }
        if (sql.startsWith('update admin_email_change_otps set attempts = attempts + 1')) {
            const challenge = emailChallenges.find((candidate) => candidate.id === params[0]);
            if (challenge) {
                challenge.attempts += 1;
                if (challenge.attempts >= params[1]) challenge.consumed = true;
            }
            return { rows: [] };
        }
        if (sql.startsWith('update admin_email_change_otps set consumed_at = now() where id = $1')) {
            const challenge = emailChallenges.find((candidate) => candidate.id === params[0]);
            if (challenge) challenge.consumed = true;
            return { rows: [] };
        }
        if (sql.startsWith('update admin_users set password_hash = $1')) {
            account.password_hash = params[0];
            account.auth_version += 1;
            return { rows: [{ id: account.id, email: account.email, role: account.role, auth_version: account.auth_version }] };
        }
        if (sql.startsWith('update admin_users set email = $1')) {
            account.email = params[0];
            account.auth_version += 1;
            return { rows: [{ id: account.id, email: account.email, role: account.role, auth_version: account.auth_version }] };
        }
        if (sql.startsWith('update page_clients set email = $1')) return { rows: [] };
        if (sql.startsWith('update page_client_login_otps set consumed_at = now()')) return { rows: [] };
        if (sql.startsWith('update page_client_login_links set consumed_at = now()')) return { rows: [] };
        if (sql.startsWith('update admin_login_otps set consumed_at = now()')) return { rows: [] };
        if (sql.startsWith('update admin_login_links set consumed_at = now()')) return { rows: [] };
        if (sql.startsWith('update admin_users set auth_version = auth_version + 1')) {
            if (account.active && account.id === params[0] && account.auth_version === params[1]) {
                account.auth_version += 1;
                return { rows: [{ id: account.id }] };
            }
            return { rows: [] };
        }
        if (sql.startsWith('insert into security_logs')) {
            const event = params[1] || sql.match(/values \(\$1, '([^']+)'/)?.[1];
            auditEvents.push({ event, details: params[2] || '{}' });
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

    let token = jwt.sign({ sub: adminId }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const request = (path, body, sessionToken = token) => fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${sessionToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });

    const rejectedPassword = await request('/profile/password', {
        currentPassword: 'wrong-password',
        newPassword: 'replacement-admin-password',
        confirmPassword: 'replacement-admin-password',
    });
    assert.equal(rejectedPassword.status, 401);
    assert.equal(await verifyPassword('initial-admin-password', account.password_hash), true);

    const passwordResponse = await request('/profile/password', {
        currentPassword: 'initial-admin-password',
        newPassword: 'replacement-admin-password',
        confirmPassword: 'replacement-admin-password',
    });
    assert.equal(passwordResponse.status, 200);
    assert.equal(await verifyPassword('replacement-admin-password', account.password_hash), true);
    const staleToken = token;
    const staleTokenResponse = await request('/profile/email/request-code', {
        email: 'new-admin@example.com',
        currentPassword: 'replacement-admin-password',
    }, staleToken);
    assert.equal(staleTokenResponse.status, 401);
    const refreshedCookie = passwordResponse.headers.get('set-cookie').split(';', 1)[0];
    token = refreshedCookie.slice(`${COOKIE_NAME}=`.length);
    assert.equal(jwt.verify(token, process.env.JWT_SECRET).ver, 1);

    const emailRequestResponse = await request('/profile/email/request-code', {
        email: 'new-admin@example.com',
        currentPassword: 'replacement-admin-password',
    });
    assert.equal(emailRequestResponse.status, 202);
    assert.match(sentMessages[0].subject, /confirm.*email change/i);
    const code = sentMessages[0].text.match(/\b(\d{6})\b/)[1];

    const wrongEmailCode = await request('/profile/email/verify-code', {
        email: 'different-admin@example.com',
        code,
    });
    assert.equal(wrongEmailCode.status, 401);

    const wrongConfirmationCode = code === '000000' ? '000001' : '000000';
    const rejectedConfirmation = await request('/profile/email/verify-code', {
        email: 'new-admin@example.com',
        code: wrongConfirmationCode,
    });
    assert.equal(rejectedConfirmation.status, 401);
    const sessionBeforeEmailChange = token;
    const emailResponse = await request('/profile/email/verify-code', {
        email: 'new-admin@example.com',
        code,
    });
    assert.equal(emailResponse.status, 200);
    assert.equal(account.email, 'new-admin@example.com');
    const emailCookie = emailResponse.headers.get('set-cookie').split(';', 1)[0];
    const updatedEmailToken = emailCookie.slice(`${COOKIE_NAME}=`.length);
    assert.equal(jwt.verify(updatedEmailToken, process.env.JWT_SECRET).ver, 2);
    const revokedEmailSession = await fetch(`${baseUrl}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${sessionBeforeEmailChange}`,
        },
    });
    assert.equal(revokedEmailSession.status, 401);
    const invalidPasswordLogin = await request('/auth/password', {
        email: account.email,
        password: 'wrong-password',
    });
    assert.equal(invalidPasswordLogin.status, 401);
    const passwordLogin = await request('/auth/password', {
        email: account.email,
        password: 'replacement-admin-password',
    });
    assert.equal(passwordLogin.status, 200);
    assert.deepEqual(await passwordLogin.json(), {
        user: { id: adminId, email: account.email, role: 'admin' },
    });
    const passwordLoginCookie = passwordLogin.headers.get('set-cookie').split(';', 1)[0];
    const passwordLoginToken = passwordLoginCookie.slice(`${COOKIE_NAME}=`.length);
    assert.equal(jwt.verify(passwordLoginToken, process.env.JWT_SECRET).ver, 2);
    const logoutResponse = await request('/auth/logout', {}, passwordLoginToken);
    assert.equal(logoutResponse.status, 204);
    assert.match(logoutResponse.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/i);
    assert.equal(account.auth_version, 3);
    const loggedOutSession = await fetch(`${baseUrl}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: passwordLoginCookie,
        },
    });
    assert.equal(loggedOutSession.status, 401);
    assert.deepEqual(auditEvents.map((entry) => entry.event), [
        'auth.password_changed',
        'user.email_change_requested',
        'auth.email_change_code_failed',
        'user.email_changed',
        'auth.password_login_failed',
        'auth.password_login_succeeded',
    ]);
    assert.equal(auditEvents.some((entry) => /replacement-admin-password|new-admin@example.com/.test(entry.details)), false);
    assert.notEqual(
        hashEmailChangeCode(adminId, 'new-admin@example.com', code),
        hashEmailChangeCode(adminId, 'different-admin@example.com', code),
    );
});
