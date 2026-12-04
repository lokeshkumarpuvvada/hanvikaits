const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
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
    hashPassword,
    hashTotpRecoveryCode,
    verifyPassword,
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

test('Super Admin sign-in requires a fresh authenticator code or an unused recovery code', async (t) => {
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
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const recoveryCode = '97ac0e8d42b03c2f68b8d7af';
    const consumedRecoveryCodes = new Set();
    const account = {
        id: adminId,
        email: 'owner@example.test',
        role: 'super_admin',
        password_hash: await hashPassword('a-secure-test-password'),
        auth_version: 0,
        active: true,
        email_verified_at: new Date(0),
        email_verification_required: false,
        totp_secret_encrypted: null,
        totp_enabled_at: new Date(0),
        totp_last_used_step: -1,
    };
    const securityEvents = [];

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.ADMIN_SUPER_ADMIN_EMAIL = account.email;
    process.env.ADMIN_TOTP_ENCRYPTION_KEY = 'test-totp-encryption-key-with-at-least-32-bytes';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    account.totp_secret_encrypted = encryptTotpSecret(secret);
    const recoveryHash = hashTotpRecoveryCode(adminId, recoveryCode);

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, password_hash, auth_version')) {
            return { rows: account.active && account.email === params[0] ? [{ ...account }] : [] };
        }
        if (sql.startsWith('select id, auth_version, totp_secret_encrypted, totp_enabled_at')) {
            return { rows: account.active ? [{
                id: account.id,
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
        if (sql.startsWith('insert into security_logs')) {
            securityEvents.push({ event: params[1], details: params[2] || '{}' });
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

    const endpoint = `http://127.0.0.1:${server.address().port}/api/admin/auth/password`;
    const login = async (body) => fetch(endpoint, {
        method: 'POST',
        headers: {
            Origin: process.env.ADMIN_ORIGIN,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: account.email, password: 'a-secure-test-password', ...body }),
    });
    const currentCode = createTotpCode(secret, Date.now());
    const invalidCode = currentCode === '000000' ? '000001' : '000000';
    const invalidLogin = await login({ totpCode: invalidCode });
    assert.equal(invalidLogin.status, 401);

    const authenticated = await login({ totpCode: currentCode });
    assert.equal(authenticated.status, 200);
    const token = authenticated.headers.get('set-cookie').split(';', 1)[0].slice(`${COOKIE_NAME}=`.length);
    assert.equal(jwt.verify(token, process.env.JWT_SECRET).mfa, true);
    assert.equal(await verifyPassword('a-secure-test-password', account.password_hash), true);

    const replayedCode = await login({ totpCode: currentCode });
    assert.equal(replayedCode.status, 401);
    const recoveryLogin = await login({ recoveryCode });
    assert.equal(recoveryLogin.status, 200);
    const reusedRecoveryCode = await login({ recoveryCode });
    assert.equal(reusedRecoveryCode.status, 401);
    assert.equal(consumedRecoveryCodes.size, 1);
    assert.equal(securityEvents.some((entry) => /a-secure-test-password|97ac0e8d42b03c2f68b8d7af/.test(entry.details)), false);
});

test('setup-only sessions can enroll TOTP but cannot access the panel before MFA is complete', async (t) => {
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
        password_hash: await hashPassword('a-secure-test-password'),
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
        if (sql.startsWith('select id, email, role, auth_version, password_hash, totp_secret_encrypted, totp_enabled_at from admin_users')) {
            return { rows: account.active ? [{
                id: account.id,
                email: account.email,
                role: account.role,
                auth_version: account.auth_version,
                password_hash: account.password_hash,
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
