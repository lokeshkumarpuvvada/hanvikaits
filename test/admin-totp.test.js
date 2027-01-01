const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { Pool } = require('pg');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool } = require('../src/admin/database');
const {
    COOKIE_NAME,
    decryptTotpSecret,
    encryptTotpSecret,
    generateTotpRecoveryCodes,
    generateTotpSecret,
    hashTotpRecoveryCode,
    verifyTotpCode,
} = require('../src/admin/security');

test('TOTP validates RFC 6238 codes once and encrypts authenticator secrets', () => {
    const previousKey = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
    process.env.ADMIN_TOTP_ENCRYPTION_KEY = 'test-totp-encryption-key-with-at-least-32-bytes';

    try {
        const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
        assert.equal(verifyTotpCode(rfcSecret, '287082', 59000), 1);
        assert.equal(verifyTotpCode(rfcSecret, '287082', 59000, 1), null);
        assert.equal(verifyTotpCode(rfcSecret, '000000', 59000), null);
        assert.equal(verifyTotpCode(rfcSecret, '12345', 59000), null);

        const generatedSecret = generateTotpSecret();
        const encrypted = encryptTotpSecret(generatedSecret);
        assert.equal(decryptTotpSecret(encrypted), generatedSecret);
        const [version, iv, tag, ciphertext] = encrypted.split(':');
        const tamperedTag = `${tag[0] === 'A' ? 'B' : 'A'}${tag.slice(1)}`;
        assert.throws(() => decryptTotpSecret(`${version}:${iv}:${tamperedTag}:${ciphertext}`));

        const recoveryCodes = generateTotpRecoveryCodes();
        assert.equal(recoveryCodes.length, 10);
        assert.equal(new Set(recoveryCodes).size, recoveryCodes.length);
        assert.equal(hashTotpRecoveryCode('user-1', recoveryCodes[0]), hashTotpRecoveryCode('user-1', recoveryCodes[0].toUpperCase()));
        assert.notEqual(hashTotpRecoveryCode('user-1', recoveryCodes[0]), hashTotpRecoveryCode('user-2', recoveryCodes[0]));
    } finally {
        if (previousKey === undefined) delete process.env.ADMIN_TOTP_ENCRYPTION_KEY;
        else process.env.ADMIN_TOTP_ENCRYPTION_KEY = previousKey;
    }
});

test('Super Admin sign-in verifies a server-addressed email code before TOTP or recovery code', async (t) => {
    const envKeys = [
        'ADMIN_EMAIL_PROVIDER',
        'ADMIN_ORIGIN',
        'ADMIN_SUPER_ADMIN_EMAIL',
        'ADMIN_TOTP_ENCRYPTION_KEY',
        'DATABASE_SSL',
        'DATABASE_URL',
        'JWT_SECRET',
        'SMTP_FROM',
        'SMTP_HOST',
        'SMTP_PASSWORD',
        'SMTP_PORT',
        'SMTP_SECURE',
        'SMTP_USER',
    ];
    const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
    const previousMethods = {
        connect: Pool.prototype.connect,
        end: Pool.prototype.end,
        query: Pool.prototype.query,
        createTransport: nodemailer.createTransport,
    };
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const recoveryCode = '97ac0e8d42b03c2f68b8d7af';
    const consumedRecoveryCodes = new Set();
    const otpChallenges = [];
    const sentMessages = [];
    const securityEvents = [];
    const account = {
        id: adminId,
        email: 'owner@example.test',
        role: 'super_admin',
        password_hash: null,
        auth_version: 0,
        active: true,
        email_verified_at: new Date(0),
        email_verification_required: false,
        password_set: false,
        totp_secret_encrypted: null,
        totp_enabled_at: new Date(0),
        totp_last_used_step: -1,
    };

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = account.email;
    process.env.ADMIN_TOTP_ENCRYPTION_KEY = 'test-totp-encryption-key-with-at-least-32-bytes';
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
    account.totp_secret_encrypted = encryptTotpSecret(secret);
    const recoveryHash = hashTotpRecoveryCode(adminId, recoveryCode);

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, password_hash, auth_version, email_verified_at')) {
            return { rows: account.active && account.email === params[0] ? [{ ...account }] : [] };
        }
        if (sql.startsWith('select id, email, role from admin_users where email = $1 and role =')) {
            return { rows: account.active && params[0] === account.email ? [{ ...account }] : [] };
        }
        if (sql.startsWith('select id, email, role, totp_enabled_at from admin_users where email = $1')) {
            return { rows: account.active && params[0] === account.email ? [{ ...account }] : [] };
        }
        if (sql.startsWith('select id from admin_users where email = $1 and role = \'super_admin\'')) {
            return { rows: account.active && params[0] === account.email ? [{ id: account.id }] : [] };
        }
        if (sql.startsWith('select id from admin_users where id = $1 and active = true for update')) {
            return { rows: account.active && params[0] === account.id ? [{ id: account.id }] : [] };
        }
        if (sql.startsWith('select count(*)::int as count from admin_login_otps')) {
            return { rows: [{ count: otpChallenges.length }] };
        }
        if (sql.startsWith('update admin_login_otps set consumed_at = now() where user_id = $1')) {
            for (const challenge of otpChallenges) {
                if (challenge.user_id === params[0] && !challenge.consumed_at) challenge.consumed_at = true;
            }
            return { rows: [] };
        }
        if (sql.startsWith('insert into admin_login_otps')) {
            const challenge = {
                id: `otp-${otpChallenges.length + 1}`,
                user_id: params[0],
                code_hash: params[1],
                attempts: 0,
                consumed_at: false,
            };
            otpChallenges.push(challenge);
            return { rows: [{ id: challenge.id }] };
        }
        if (sql.startsWith('select otp.id, otp.code_hash, users.id as user_id, users.role from admin_login_otps')) {
            const challenge = [...otpChallenges].reverse().find((item) => !item.consumed_at && item.attempts < params[1]);
            return { rows: challenge ? [{ ...challenge, role: account.role }] : [] };
        }
        if (sql.startsWith('select otp.id, otp.code_hash, users.id as user_id, users.role, users.totp_enabled_at')) {
            const challenge = [...otpChallenges].reverse().find((item) => !item.consumed_at && item.attempts < params[1]);
            return { rows: challenge ? [{ ...challenge, role: account.role, totp_enabled_at: account.totp_enabled_at }] : [] };
        }
        if (sql.startsWith('update admin_login_otps set attempts = attempts + 1')) {
            const challenge = otpChallenges.find((item) => item.id === params[0]);
            if (challenge) challenge.attempts += 1;
            return { rows: [] };
        }
        if (sql.startsWith('insert into security_logs')) {
            securityEvents.push({ event: params[1], details: params[2] || '{}' });
            return { rows: [] };
        }
        if (sql.startsWith('select otp.id, users.id as user_id, users.email, users.role')) {
            const challenge = otpChallenges.find((item) => item.id === params[0]
                && item.user_id === params[1]
                && item.code_hash === params[3]
                && !item.consumed_at
                && item.attempts < params[4]);
            return { rows: challenge && account.active ? [{
                id: challenge.id,
                user_id: account.id,
                email: account.email,
                role: account.role,
                active: account.active,
                auth_version: account.auth_version,
                email_verified_at: account.email_verified_at,
                email_verification_required: account.email_verification_required,
                totp_enabled_at: account.totp_enabled_at,
            }] : [] };
        }
        if (sql.startsWith('update admin_login_otps set consumed_at = now() where id = $1')) {
            const challenge = otpChallenges.find((item) => item.id === params[0] && !item.consumed_at);
            if (!challenge || challenge.attempts >= params[1]) return { rows: [] };
            challenge.consumed_at = true;
            return { rows: [{ id: challenge.id }] };
        }
        if (sql.startsWith('update admin_users set email_verified_at = coalesce')) {
            account.email_verified_at = account.email_verified_at || new Date();
            account.email_verification_required = false;
            return { rows: [{ ...account }] };
        }
        if (sql.startsWith('select permissions from admin_roles where name = $1')) {
            return { rows: [{ permissions: ['pages.view'] }] };
        }
        if (sql.startsWith('select exists (select 1 from admin_push_subscriptions')) {
            return { rows: [{ registered: false }] };
        }
        if (sql.startsWith('insert into page_clients')) {
            return { rows: [] };
        }
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            return { rows: account.active ? [{ ...account }] : [] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{ label: 'Super administrator', description: 'Full access.', permissions: ['pages.view'] }] };
        }
        if (sql.startsWith('select id, role, auth_version, totp_secret_encrypted, totp_enabled_at, totp_last_used_step')) {
            return { rows: account.active ? [{
                id: account.id,
                role: account.role,
                auth_version: account.auth_version,
                totp_secret_encrypted: account.totp_secret_encrypted,
                totp_enabled_at: account.totp_enabled_at,
                totp_last_used_step: account.totp_last_used_step,
            }] : [] };
        }
        if (sql.startsWith('update admin_users set totp_last_used_step = $1')) {
            account.totp_last_used_step = params[0];
            return { rows: [] };
        }
        if (sql.startsWith('update admin_totp_recovery_codes')) {
            if (params[1] !== recoveryHash || consumedRecoveryCodes.has(recoveryHash)) return { rows: [] };
            consumedRecoveryCodes.add(recoveryHash);
            return { rows: [{ id: 1 }] };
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
    const request = (path, body = {}, token) => fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            'Content-Type': 'application/json',
            ...(token ? { Cookie: `${COOKIE_NAME}=${token}` } : {}),
        },
        body: JSON.stringify(body),
    });
    const requestEmailCode = async () => {
        const response = await request('/auth/super-admin/request-code', {
            email: 'untrusted@example.test',
        });
        assert.equal(response.status, 202);
        const responseBody = await response.text();
        assert.equal(responseBody.includes(account.email), false);
        assert.equal(sentMessages.at(-1).to, account.email);
        const emailCode = sentMessages.at(-1).text.match(/\n\n(\d{6})\n\nSelect and copy/)?.[1];
        assert.ok(emailCode);
        return emailCode;
    };
    const verifyEmailCode = async (emailCode) => {
        const response = await request('/auth/super-admin/verify-email-code', { code: emailCode });
        assert.equal(response.status, 200);
        const result = await response.json();
        const token = response.headers.get('set-cookie').split(';', 1)[0].slice(`${COOKIE_NAME}=`.length);
        return { result, token };
    };

    const legacyPasswordLogin = await request('/auth/password', {
        email: account.email,
        password: 'legacy-password-is-not-accepted',
    });
    assert.equal(legacyPasswordLogin.status, 401);

    const legacyEmailCodeRequest = await request('/auth/request-code', { email: account.email });
    assert.equal(legacyEmailCodeRequest.status, 403);
    assert.match(await legacyEmailCodeRequest.text(), /Super Admin sign-in/);
    assert.equal(sentMessages.length, 0);

    const currentCode = createTotpCode(secret, Date.now());
    const invalidCode = currentCode === '000000' ? '000001' : '000000';
    const emailCode = await requestEmailCode();

    const legacyEmailVerify = await request('/auth/verify-code', {
        email: account.email,
        code: emailCode,
    });
    assert.equal(legacyEmailVerify.status, 403);

    const { result: firstFactorResult, token: challengeToken } = await verifyEmailCode(emailCode);
    assert.equal(firstFactorResult.nextStep, 'authenticator');
    const challengeClaims = jwt.verify(challengeToken, process.env.JWT_SECRET);
    assert.equal(challengeClaims.mfaEmailVerified, true);
    assert.notEqual(challengeClaims.mfa, true);
    assert.ok(challengeClaims.exp - challengeClaims.iat <= 300);
    const incompleteSession = await fetch(`${baseUrl}/auth/me`, {
        headers: { Cookie: `${COOKIE_NAME}=${challengeToken}` },
    });
    assert.equal(incompleteSession.status, 403);
    const incompleteFeature = await fetch(`${baseUrl}/users`, {
        headers: { Cookie: `${COOKIE_NAME}=${challengeToken}` },
    });
    assert.equal(incompleteFeature.status, 403);

    const invalidTotp = await request('/auth/super-admin/verify-totp', { totpCode: invalidCode }, challengeToken);
    assert.equal(invalidTotp.status, 401);
    const authenticated = await request('/auth/super-admin/verify-totp', { totpCode: currentCode }, challengeToken);
    assert.equal(authenticated.status, 200);
    const authenticatedToken = authenticated.headers.get('set-cookie').split(';', 1)[0].slice(`${COOKIE_NAME}=`.length);
    assert.equal(jwt.verify(authenticatedToken, process.env.JWT_SECRET).mfa, true);

    const replayedCode = await request('/auth/super-admin/verify-totp', { totpCode: currentCode }, challengeToken);
    assert.equal(replayedCode.status, 401);

    const recoveryEmailCode = await requestEmailCode();
    const { result: recoveryFactorResult, token: recoveryChallengeToken } = await verifyEmailCode(recoveryEmailCode);
    assert.equal(recoveryFactorResult.nextStep, 'authenticator');
    const recoveryLogin = await request('/auth/super-admin/verify-totp', { recoveryCode }, recoveryChallengeToken);
    assert.equal(recoveryLogin.status, 200);
    const reusedRecoveryCode = await request('/auth/super-admin/verify-totp', { recoveryCode }, recoveryChallengeToken);
    assert.equal(reusedRecoveryCode.status, 401);
    assert.equal(consumedRecoveryCodes.size, 1);
    assert.equal(securityEvents.some((entry) => /legacy-password-is-not-accepted|97ac0e8d42b03c2f68b8d7af/.test(entry.details)), false);

    account.totp_enabled_at = null;
    account.totp_secret_encrypted = null;
    account.totp_last_used_step = -1;
    const setupEmailCode = await requestEmailCode();
    const { result: setupResult, token: setupToken } = await verifyEmailCode(setupEmailCode);
    assert.equal(setupResult.nextStep, 'authenticator-setup');
    const setupClaims = jwt.verify(setupToken, process.env.JWT_SECRET);
    assert.equal(setupClaims.mfaSetupOnly, true);
    assert.notEqual(setupClaims.mfa, true);
    const setupUser = await fetch(`${baseUrl}/auth/me`, {
        headers: { Cookie: `${COOKIE_NAME}=${setupToken}` },
    });
    assert.equal(setupUser.status, 200);
    assert.equal((await setupUser.json()).user.mfaSetupRequired, true);
});

test('setup-only email sessions can enroll TOTP without a password or panel access', async (t) => {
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
    };
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const account = {
        id: adminId,
        email: 'owner@example.test',
        role: 'super_admin',
        password_hash: null,
        auth_version: 0,
        active: true,
        email_verified_at: new Date(0),
        email_verification_required: false,
        totp_secret_encrypted: null,
        totp_enabled_at: null,
        totp_last_used_step: -1,
    };
    const recoveryHashes = [];
    const setupEvents = [];

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = account.email;
    process.env.ADMIN_TOTP_ENCRYPTION_KEY = 'test-totp-encryption-key-with-at-least-32-bytes';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            return { rows: account.active ? [{
                id: account.id,
                email: account.email,
                role: account.role,
                auth_version: account.auth_version,
                email_verified_at: account.email_verified_at,
                email_verification_required: account.email_verification_required,
                password_set: Boolean(account.password_hash),
                totp_enabled_at: account.totp_enabled_at,
            }] : [] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{ label: 'Super administrator', description: 'Full access.', permissions: ['*'] }] };
        }
        if (sql.startsWith('update admin_users set totp_secret_encrypted = $1')) {
            if (account.totp_enabled_at) return { rows: [] };
            account.totp_secret_encrypted = params[0];
            return { rows: [{ id: account.id }], rowCount: 1 };
        }
        if (sql.startsWith('select id, email, role, auth_version, totp_secret_encrypted, totp_enabled_at from admin_users')) {
            return { rows: account.active ? [{
                id: account.id,
                email: account.email,
                role: account.role,
                auth_version: account.auth_version,
                totp_secret_encrypted: account.totp_secret_encrypted,
                totp_enabled_at: account.totp_enabled_at,
            }] : [] };
        }
        if (sql.startsWith('update admin_users set totp_enabled_at = now()')) {
            account.totp_enabled_at = new Date();
            account.totp_last_used_step = params[0];
            account.auth_version += 1;
            return { rows: [{
                id: account.id,
                email: account.email,
                role: account.role,
                auth_version: account.auth_version,
            }] };
        }
        if (sql.startsWith('insert into admin_totp_recovery_codes')) {
            recoveryHashes.push(params[1]);
            return { rows: [] };
        }
        if (sql.startsWith('insert into security_logs')) {
            setupEvents.push({ event: params[1], details: params[2] || '{}' });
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

    const token = jwt.sign({ sub: adminId, ver: 0, mfaSetupOnly: true }, process.env.JWT_SECRET, {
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

    const protectedFeature = await fetch(`${baseUrl}/users`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${token}`,
        },
    });
    assert.equal(protectedFeature.status, 403);

    const setup = await request('/auth/totp/setup', {});
    assert.equal(setup.status, 200);
    const { secret } = await setup.json();
    assert.ok(secret);
    assert.notEqual(secret, account.totp_secret_encrypted);

    const validCode = createTotpCode(secret, Date.now());
    const invalidCode = validCode === '000000' ? '000001' : '000000';
    const failedSetup = await request('/auth/totp/verify-setup', { code: invalidCode });
    assert.equal(failedSetup.status, 401);
    assert.equal(account.totp_enabled_at, null);

    const verifiedSetup = await request('/auth/totp/verify-setup', { code: validCode });
    assert.equal(verifiedSetup.status, 200, await verifiedSetup.clone().text());
    const result = await verifiedSetup.json();
    assert.equal(result.recoveryCodes.length, 10);
    assert.equal(recoveryHashes.length, 10);
    assert.equal(account.auth_version, 1);
    assert.equal(jwt.verify(
        verifiedSetup.headers.get('set-cookie').split(';', 1)[0].slice(`${COOKIE_NAME}=`.length),
        process.env.JWT_SECRET,
    ).mfa, true);

    const authenticatedMe = await fetch(`${baseUrl}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${verifiedSetup.headers.get('set-cookie').split(';', 1)[0].slice(`${COOKIE_NAME}=`.length)}`,
        },
    });
    assert.equal(authenticatedMe.status, 200);
    assert.equal((await authenticatedMe.json()).user.mfaSetupRequired, false);

    const staleSetupToken = jwt.sign({ sub: adminId, ver: 1, mfaSetupOnly: true }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const staleSetupSession = await fetch(`${baseUrl}/auth/me`, {
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            Cookie: `${COOKIE_NAME}=${staleSetupToken}`,
        },
    });
    assert.equal(staleSetupSession.status, 403);
    assert.deepEqual(setupEvents.map((entry) => entry.event), [
        'auth.totp_setup_started',
        'auth.totp_setup_failed',
        'auth.totp_enabled',
    ]);
});

function createTotpCode(secret, timestamp) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const character of secret) {
        value = (value << 5) | alphabet.indexOf(character);
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(timestamp / 30000)));
    const digest = crypto.createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
    const offset = digest[digest.length - 1] & 15;
    const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1000000;
    return String(code).padStart(6, '0');
}
