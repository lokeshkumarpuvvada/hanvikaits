const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const { BUILTIN_ROLES } = require('../src/admin/roles');
const { COOKIE_NAME, hashLoginCode } = require('../src/admin/security');

test('new team members verify an emailed code before role-based client sign-in links', async (t) => {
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
    const actorId = 'c0a80101-0000-4000-8000-000000000001';
    const memberId = 'c0a80101-0000-4000-8000-000000000002';
    const clientId = 'c0a80101-0000-4000-8000-000000000003';
    const users = new Map([
        [actorId, {
            id: actorId,
            email: 'owner@example.test',
            role: 'super_admin',
            active: true,
            auth_version: 0,
            email_verified_at: new Date(0),
            password_hash: 'test-password-hash',
            password_set: true,
            totp_enabled_at: new Date(0),
        }],
    ]);
    const roles = new Map(BUILTIN_ROLES.map((role) => [role.name, {
        ...role,
        label: role.label,
    }]));
    roles.set('custom_editor', {
        name: 'custom_editor',
        permissions: ['pages.view'],
    });
    const adminOtps = [];
    const clientOtps = [];
    const clientLoginLinks = [];
    const pageClients = new Map();
    const verificationLinks = [];
    const invitations = [];
    const sentMessages = [];
    let otpId = 0;
    let clientLinkId = 0;

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = 'owner@example.test';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    process.env.ADMIN_EMAIL_PROVIDER = 'smtp';
    process.env.SMTP_FROM = 'Hanvika Admin <admin@example.test>';
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_PASSWORD = 'test-password';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    process.env.SMTP_USER = 'admin@example.test';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            const user = users.get(params[0]);
            return { rows: user?.active ? [{
                ...user,
                password_set: Boolean(user.password_hash),
                totp_enabled_at: user.totp_enabled_at || null,
            }] : [] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            const role = roles.get(params[0]);
            return { rows: role ? [{
                label: role.label,
                description: role.description,
                permissions: role.permissions,
            }] : [] };
        }
        if (sql.startsWith('select name from admin_roles where name = $1')) {
            return { rows: roles.has(params[0]) ? [{ name: params[0] }] : [] };
        }
        if (sql.startsWith('select id, email, role, totp_enabled_at from admin_users where email = $1')) {
            const user = [...users.values()].find((candidate) => candidate.email === params[0] && candidate.active);
            return { rows: user ? [{ ...user }] : [] };
        }
        if (sql.startsWith('select id from admin_users where email = $1 for update')) {
            const user = [...users.values()].find((candidate) => candidate.email === params[0]);
            return { rows: user ? [{ id: user.id }] : [] };
        }
        if (sql.startsWith('select count(*)::int as count from admin_user_invitations')) {
            return { rows: [{ count: invitations.filter((invite) => invite.email === params[0]).length }] };
        }
        if (sql.startsWith('insert into admin_user_invitations')) {
            const invite = {
                id: `invitation-${invitations.length + 1}`,
                email: params[0],
                role: params[1],
                invited_by: params[2],
                code_hash: params[3],
                attempts: 0,
                consumed: false,
            };
            invitations.push(invite);
            return { rows: [{ id: invite.id }] };
        }
        if (sql.startsWith('select id, email, role, invited_by, code_hash from admin_user_invitations')) {
            const invite = invitations.find((candidate) => (
                candidate.email === params[0] && !candidate.consumed && candidate.attempts < params[1]
            ));
            return { rows: invite ? [{ ...invite }] : [] };
        }
        if (sql.startsWith('update admin_user_invitations set attempts = attempts + 1')) {
            const invite = invitations.find((candidate) => candidate.id === params[0]);
            if (invite) invite.attempts += 1;
            return { rows: [] };
        }
        if (sql.startsWith('select id, email, role, invited_by from admin_user_invitations')) {
            const invite = invitations.find((candidate) => (
                candidate.id === params[0]
                && candidate.email === params[1]
                && candidate.code_hash === params[2]
                && !candidate.consumed
                && candidate.attempts < params[3]
            ));
            return { rows: invite ? [{
                id: invite.id,
                email: invite.email,
                role: invite.role,
                invited_by: invite.invited_by,
            }] : [] };
        }
        if (sql.startsWith('select id, email, role, invited_by from admin_user_invitations')) {
            const invite = invitations.find((candidate) => candidate.token_hash === params[0] && !candidate.consumed);
            return { rows: invite ? [{
                id: invite.id,
                email: invite.email,
                role: invite.role,
                invited_by: invite.invited_by,
            }] : [] };
        }
        if (sql.startsWith('insert into admin_users (email, role, email_verified_at, email_verification_required)')) {
            const user = {
                id: memberId,
                email: params[0],
                role: params[1],
                active: true,
                auth_version: 0,
                email_verified_at: new Date(1),
                email_verification_required: false,
                created_at: new Date(0),
            };
            users.set(memberId, user);
            return { rows: [{ ...user }] };
        }
        if (sql.startsWith('update admin_user_invitations set consumed_at = now()')) {
            const invite = invitations.find((candidate) => candidate.id === params[0]);
            if (invite) invite.consumed = true;
            return { rows: [] };
        }
        if (sql.startsWith('select id from admin_users where id = $1 and active = true for update')) {
            const user = users.get(params[0]);
            return { rows: user?.active ? [{ id: user.id }] : [] };
        }
        if (sql.startsWith('select id, email_verified_at from admin_users where id = $1 and active = true for update')) {
            const user = users.get(params[0]);
            return { rows: user?.active ? [{ id: user.id, email_verified_at: user.email_verified_at }] : [] };
        }
        if (sql.startsWith('select count(*)::int as count from admin_email_verification_tokens')) {
            return { rows: [{ count: verificationLinks.filter((link) => link.user_id === params[0]).length }] };
        }
        if (sql.startsWith('update admin_email_verification_tokens set consumed_at = now() where user_id = $1')) {
            verificationLinks.forEach((link) => { if (link.user_id === params[0]) link.consumed = true; });
            return { rows: [] };
        }
        if (sql.startsWith('insert into admin_email_verification_tokens')) {
            const link = { id: `verification-${verificationLinks.length + 1}`, user_id: params[0], token_hash: params[1], consumed: false };
            verificationLinks.push(link);
            return { rows: [{ id: link.id }] };
        }
        if (sql.startsWith('select link.id, link.user_id from admin_email_verification_tokens as link')) {
            const link = verificationLinks.find((candidate) => candidate.token_hash === params[0] && !candidate.consumed);
            const user = users.get(link?.user_id);
            return { rows: link && user?.active ? [{ id: link.id, user_id: link.user_id }] : [] };
        }
        if (sql.startsWith('update admin_email_verification_tokens set consumed_at = now() where id = $1')) {
            const link = verificationLinks.find((candidate) => candidate.id === params[0]);
            if (link) link.consumed = true;
            return { rows: [] };
        }
        if (sql.startsWith('select count(*)::int as count from admin_login_otps')) {
            const recent = adminOtps.filter((otp) => otp.user_id === params[0]);
            return { rows: [{ count: recent.length }] };
        }
        if (sql.startsWith('update admin_login_otps set consumed_at = now()')) {
            adminOtps.forEach((otp) => { if (otp.user_id === params[0]) otp.consumed = true; });
            return { rows: [] };
        }
        if (sql.startsWith('insert into admin_login_otps')) {
            const otp = {
                id: `admin-otp-${++otpId}`,
                user_id: params[0],
                code_hash: params[1],
                consumed: false,
            };
            adminOtps.push(otp);
            return { rows: [{ id: otp.id }] };
        }
        if (sql.startsWith('select otp.id, otp.code_hash, users.id as user_id, users.role, users.totp_enabled_at from admin_login_otps as otp')) {
            const user = [...users.values()].find((candidate) => candidate.email === params[0] && candidate.active);
            const otp = adminOtps.find((candidate) => candidate.user_id === user?.id && !candidate.consumed);
            return { rows: otp ? [{
                id: otp.id,
                code_hash: otp.code_hash,
                user_id: user.id,
                role: user.role,
                totp_enabled_at: user.totp_enabled_at,
            }] : [] };
        }
        if (sql.startsWith('update admin_login_otps as otp set consumed_at = now()')) {
            const otp = adminOtps.find((candidate) => candidate.id === params[0] && !candidate.consumed);
            const user = users.get(otp?.user_id);
            if (!otp || !user?.active || otp.code_hash !== params[1]) return { rows: [] };
            otp.consumed = true;
            return { rows: [{
                id: user.id,
                email: user.email,
                role: user.role,
                active: user.active,
                auth_version: user.auth_version,
                email_verified_at: user.email_verified_at,
            }] };
        }
        if (sql.startsWith('update admin_users set email_verified_at = coalesce')) {
            const user = users.get(params[0]);
            if (!user) return { rows: [] };
            user.email_verified_at = user.email_verified_at || new Date(1);
            user.email_verification_required = false;
            return { rows: [{ ...user }] };
        }
        if (sql.startsWith('select permissions from admin_roles where name = $1')) {
            const role = roles.get(params[0]);
            return { rows: role ? [{ permissions: role.permissions }] : [] };
        }
        if (sql.startsWith('insert into page_clients (email, admin_user_id)')) {
            const user = users.get(params[1]);
            const existing = pageClients.get(params[0]);
            pageClients.set(params[0], {
                id: existing?.id || clientId,
                email: params[0],
                admin_user_id: params[1],
                active: true,
                auth_version: (existing?.auth_version || 0) + 1,
                user,
            });
            return { rows: [] };
        }
        if (sql.startsWith('select id from admin_users where role = \'super_admin\'')) {
            return { rows: [...users.values()]
                .filter((user) => user.role === 'super_admin' && user.active)
                .map((user) => ({ id: user.id })) };
        }
        if (sql.startsWith('select id, email, role, active, email_verified_at from admin_users where id = $1 for update')) {
            const user = users.get(params[0]);
            return { rows: user ? [{ ...user }] : [] };
        }
        if (sql.startsWith('update admin_users set role = $1')) {
            const user = users.get(params[2]);
            if (!user) return { rows: [] };
            user.role = params[0];
            user.active = params[1];
            return { rows: [{ ...user }] };
        }
        if (sql.startsWith('update page_clients set active = case when $2 then active else false end')) {
            for (const pageClient of pageClients.values()) {
                if (pageClient.admin_user_id === params[0] && !params[1]) pageClient.active = false;
            }
            return { rows: [] };
        }
        if (sql.startsWith('update page_client_login_otps set consumed_at = now()')) {
            return { rows: [] };
        }
        if (sql.startsWith('insert into security_logs')) return { rows: [] };
        if (sql.startsWith('select clients.id, clients.email')) {
            const pageClient = sql.includes('where clients.email = $1')
                ? pageClients.get(params[0])
                : [...pageClients.values()].find((candidate) => candidate.id === params[0]);
            const user = users.get(pageClient?.admin_user_id);
            const role = roles.get(user?.role);
            return { rows: pageClient?.active ? [{
                id: pageClient.id,
                email: pageClient.email,
                auth_version: pageClient.auth_version,
                adminUserId: pageClient.admin_user_id,
                adminId: user?.id,
                adminActive: user?.active,
                emailVerifiedAt: user?.email_verified_at,
                role: user?.role,
                permissions: role?.permissions,
            }] : [] };
        }
        if (sql.startsWith('select id from page_clients where id = $1 and active = true for update')) {
            const pageClient = [...pageClients.values()].find((candidate) => candidate.id === params[0] && candidate.active);
            return { rows: pageClient ? [{ id: pageClient.id }] : [] };
        }
        if (sql.startsWith('select id, admin_user_id from page_clients where id = $1 and active = true for update')) {
            const pageClient = [...pageClients.values()].find((candidate) => candidate.id === params[0] && candidate.active);
            return { rows: pageClient ? [{ id: pageClient.id, admin_user_id: pageClient.admin_user_id }] : [] };
        }
        if (sql.startsWith('select users.id as "adminid", users.active as "adminactive"')) {
            const user = users.get(params[0]);
            const role = roles.get(user?.role);
            return { rows: user ? [{
                adminId: user.id,
                adminActive: user.active,
                emailVerifiedAt: user.email_verified_at,
                role: user.role,
                permissions: role?.permissions,
            }] : [] };
        }
        if (sql.startsWith('select count(*)::int as count from page_client_login_links')) {
            const recent = clientLoginLinks.filter((link) => link.client_id === params[0]);
            return { rows: [{ count: recent.length }] };
        }
        if (sql.startsWith('update page_client_login_links set consumed_at = now() where id = $1')) {
            const link = clientLoginLinks.find((candidate) => (
                candidate.id === params[0]
                && candidate.token_hash === params[1]
                && !candidate.consumed
            ));
            if (link) link.consumed = true;
            return { rows: link ? [{ id: link.id }] : [] };
        }
        if (sql.startsWith('update page_client_login_links set consumed_at = now()')) {
            clientLoginLinks.forEach((link) => {
                const pageClient = [...pageClients.values()].find((candidate) => candidate.id === link.client_id);
                if (link.client_id === params[0] || pageClient?.admin_user_id === params[0]) link.consumed = true;
            });
            return { rows: [] };
        }
        if (sql.startsWith('insert into page_client_login_links')) {
            const link = {
                id: `client-link-${++clientLinkId}`,
                client_id: params[0],
                token_hash: params[1],
                consumed: false,
            };
            clientLoginLinks.push(link);
            return { rows: [{ id: link.id }] };
        }
        if (sql.startsWith('select link.id, link.token_hash, clients.id as client_id')) {
            const link = clientLoginLinks.find((candidate) => candidate.token_hash === params[0] && !candidate.consumed);
            const pageClient = [...pageClients.values()].find((candidate) => candidate.id === link?.client_id);
            const user = users.get(pageClient?.admin_user_id);
            const role = roles.get(user?.role);
            return { rows: link && pageClient?.active ? [{
                id: link.id,
                token_hash: link.token_hash,
                client_id: pageClient.id,
                adminUserId: pageClient.admin_user_id,
                adminId: user?.id,
                adminActive: user?.active,
                emailVerifiedAt: user?.email_verified_at,
                role: user?.role,
                permissions: role?.permissions,
            }] : [] };
        }
        if (sql.startsWith('select id, email, auth_version, admin_user_id as "adminuserid" from page_clients')) {
            const pageClient = [...pageClients.values()].find((candidate) => candidate.id === params[0] && candidate.active);
            return { rows: pageClient ? [{
                id: pageClient.id,
                email: pageClient.email,
                auth_version: pageClient.auth_version,
                adminUserId: pageClient.admin_user_id,
            }] : [] };
        }
        if (sql.startsWith('select id from page_client_login_links where id = $1 and client_id = $2')) {
            const link = clientLoginLinks.find((candidate) => (
                candidate.id === params[0]
                && candidate.client_id === params[1]
                && candidate.token_hash === params[2]
                && !candidate.consumed
            ));
            return { rows: link ? [{ id: link.id }] : [] };
        }
        if (sql.startsWith('select count(*)::int as count from page_client_login_otps')) {
            const recent = clientOtps.filter((otp) => otp.client_id === params[0]);
            return { rows: [{ count: recent.length }] };
        }
        if (sql.startsWith('update page_client_login_otps set consumed_at = now()')) {
            clientOtps.forEach((otp) => { if (otp.client_id === params[0]) otp.consumed = true; });
            return { rows: [] };
        }
        if (sql.startsWith('insert into page_client_login_otps')) {
            const otp = {
                id: `client-otp-${++otpId}`,
                client_id: params[0],
                code_hash: params[1],
                consumed: false,
            };
            clientOtps.push(otp);
            return { rows: [{ id: otp.id }] };
        }
        if (sql.startsWith('select otp.id, otp.code_hash, clients.id as client_id')) {
            const pageClient = pageClients.get(params[0]);
            const otp = clientOtps.find((candidate) => candidate.client_id === pageClient?.id && !candidate.consumed);
            const user = users.get(pageClient?.admin_user_id);
            const role = roles.get(user?.role);
            return { rows: otp && pageClient?.active ? [{
                id: otp.id,
                code_hash: otp.code_hash,
                client_id: pageClient.id,
                adminUserId: pageClient.admin_user_id,
                adminId: user?.id,
                adminActive: user?.active,
                emailVerifiedAt: user?.email_verified_at,
                role: user?.role,
                permissions: role?.permissions,
            }] : [] };
        }
        if (sql.startsWith('update page_client_login_otps as otp set consumed_at = now()')) {
            const otp = clientOtps.find((candidate) => candidate.id === params[0] && !candidate.consumed);
            const pageClient = [...pageClients.values()].find((candidate) => candidate.id === otp?.client_id);
            if (!otp || !pageClient?.active || otp.code_hash !== params[1]) return { rows: [] };
            otp.consumed = true;
            return { rows: [{
                id: pageClient.id,
                email: pageClient.email,
                auth_version: pageClient.auth_version,
            }] };
        }
        if (sql.startsWith('select p.id, p.slug, p.subdomain, p.title, p.page_type as "pagetype"')) {
            return { rows: [{
                id: 'c0a80101-0000-4000-8000-000000000004',
                slug: 'welcome',
                subdomain: null,
                title: 'Welcome',
                pageType: 'main',
                status: 'published',
                version: new Date(0).toISOString(),
                editContent: params[0],
                editLayout: params[0],
                editIdentity: params[0],
                pendingReview: false,
            }] };
        }
        if (sql.startsWith('select exists (select 1 from admin_push_subscriptions')) {
            return { rows: [{ registered: false }] };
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

    const token = jwt.sign({ sub: actorId, ver: 0, mfa: true }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const request = (path, body, sessionToken = token, method = 'POST') => fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${sessionToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });

    const superAdminCodeRequest = await request('/auth/request-code', { email: 'owner@example.test' });
    assert.equal(superAdminCodeRequest.status, 202);
    assert.equal(adminOtps.length, 0);
    assert.equal(sentMessages.length, 0);
    const legacyOtp = {
        id: 'legacy-super-admin-otp',
        user_id: actorId,
        code_hash: hashLoginCode(actorId, '123456'),
        consumed: false,
    };
    adminOtps.push(legacyOtp);
    const superAdminEmailCodeLogin = await request('/auth/verify-code', {
        email: 'owner@example.test',
        code: '123456',
    });
    assert.equal(superAdminEmailCodeLogin.status, 403);
    assert.equal(legacyOtp.consumed, false);

    const created = await request('/users', { email: 'member@example.test', role: 'custom_editor' });
    assert.equal(created.status, 202);
    assert.equal(users.has(memberId), false);
    assert.equal(pageClients.size, 0);
    assert.equal(sentMessages.length, 1);
    assert.match(sentMessages[0].subject, /verification code/i);
    const createdResult = await created.json();
    assert.equal(createdResult.verificationEmailStatus, 'sent');
    const verificationCode = sentMessages[0].text.match(/one-time code:\s*\n\n(\d{6})/i)?.[1];
    assert.ok(verificationCode);
    const unverifiedClientLink = await fetch(`${baseUrl}/client/auth/request-link`, {
        method: 'POST',
        headers: { Origin: process.env.ADMIN_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'member@example.test' }),
    });
    assert.equal(unverifiedClientLink.status, 202);
    assert.equal(sentMessages.length, 1);
    const genericLinkResponse = await unverifiedClientLink.json();

    const invalidVerification = await request(
        '/auth/verify-invitation-code',
        { email: 'member@example.test', code: verificationCode === '000000' ? '000001' : '000000' },
        '',
    );
    assert.equal(invalidVerification.status, 401);
    assert.equal(invitations[0].attempts, 1);
    assert.equal(users.has(memberId), false);

    const verification = await request(
        '/auth/verify-invitation-code',
        { email: 'member@example.test', code: verificationCode },
        '',
    );
    assert.equal(verification.status, 200, await verification.clone().text());
    assert.ok(users.get(memberId).email_verified_at);
    assert.equal(users.get(memberId).email_verification_required, false);
    assert.equal(invitations[0].consumed, true);

    const unapprovedRoleLink = await fetch(`${baseUrl}/client/auth/request-link`, {
        method: 'POST',
        headers: { Origin: process.env.ADMIN_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'member@example.test' }),
    });
    assert.equal(unapprovedRoleLink.status, 202);
    assert.deepEqual(await unapprovedRoleLink.json(), genericLinkResponse);
    assert.equal(sentMessages.length, 1);
    const unknownClientLink = await fetch(`${baseUrl}/client/auth/request-link`, {
        method: 'POST',
        headers: { Origin: process.env.ADMIN_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'unknown@example.test' }),
    });
    assert.equal(unknownClientLink.status, 202);
    assert.deepEqual(await unknownClientLink.json(), genericLinkResponse);
    assert.equal(sentMessages.length, 1);

    const changedRole = await request(`/users/${memberId}`, { role: 'viewer' }, token, 'PATCH');
    assert.equal(changedRole.status, 200, await changedRole.clone().text());
    assert.equal((await changedRole.json()).verificationEmailStatus, null);
    assert.equal(sentMessages.length, 1);
    assert.equal(pageClients.size, 1);
    assert.equal(pageClients.get('member@example.test').admin_user_id, memberId);

    const clientLinkRequest = await fetch(`${baseUrl}/client/auth/request-link`, {
        method: 'POST',
        headers: { Origin: process.env.ADMIN_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'member@example.test' }),
    });
    assert.equal(clientLinkRequest.status, 202);
    assert.equal(sentMessages.length, 2);
    assert.deepEqual(await clientLinkRequest.json(), genericLinkResponse);
    assert.match(sentMessages[1].subject, /Client Portal link/);
    assert.match(sentMessages[1].html, /HANVIKA/);
    assert.match(sentMessages[1].html, /Access Client Portal/);
    const clientLoginUrl = new URL(sentMessages[1].text.match(/https?:\/\/\S+/)[0]);
    assert.equal(clientLoginUrl.pathname, '/client/verify');
    const clientLinkToken = new URLSearchParams(clientLoginUrl.hash.slice(1)).get('token');
    assert.ok(clientLinkToken);
    assert.notEqual(clientLoginLinks[0].token_hash, clientLinkToken);

    const clientLogin = await fetch(`${baseUrl}/client/auth/verify-link`, {
        method: 'POST',
        headers: { Origin: process.env.ADMIN_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: clientLinkToken }),
    });
    assert.equal(clientLogin.status, 200, await clientLogin.clone().text());
    assert.equal((await clientLogin.clone().json()).user.canAccessPageFiles, false);
    const reusedClientLink = await fetch(`${baseUrl}/client/auth/verify-link`, {
        method: 'POST',
        headers: { Origin: process.env.ADMIN_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: clientLinkToken }),
    });
    assert.equal(reusedClientLink.status, 401);
    const clientCookie = clientLogin.headers.get('set-cookie').split(';', 1)[0];
    const pageList = await fetch(`${baseUrl}/client/pages`, {
        headers: { Cookie: clientCookie },
    });
    assert.equal(pageList.status, 200, await pageList.clone().text());
    const { pages } = await pageList.json();
    assert.equal(pages.length, 1);
    assert.equal(pages[0].editContent, false);
    const deniedPageFiles = await fetch(`${baseUrl}/client/pages/${pages[0].id}/files`, {
        headers: { Cookie: clientCookie },
    });
    assert.equal(deniedPageFiles.status, 403);

    const rejectedEdit = await fetch(`${baseUrl}/client/pages/${pages[0].id}/submit`, {
        method: 'POST',
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: clientCookie,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ blocks: [] }),
    });
    assert.equal(rejectedEdit.status, 403);
});
