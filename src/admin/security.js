const crypto = require('node:crypto');
const { promisify } = require('node:util');
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'hanvika_admin_token';
const PAGE_CLIENT_COOKIE_NAME = 'hanvika_page_client_token';
const ROLES = ['super_admin', 'admin', 'editor', 'viewer'];
const scrypt = promisify(crypto.scrypt);
const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32) {
        const error = new Error('JWT_SECRET must be configured with at least 32 bytes.');
        error.status = 503;
        throw error;
    }

    return secret;
}

function getAdminOrigin() {
    const origin = process.env.ADMIN_ORIGIN;
    if (!origin) {
        const error = new Error('ADMIN_ORIGIN must be configured for admin API access.');
        error.status = 503;
        throw error;
    }

    let parsed;
    try {
        parsed = new URL(origin);
    } catch {
        const error = new Error('ADMIN_ORIGIN must be a valid origin URL.');
        error.status = 503;
        throw error;
    }

    if (parsed.origin !== origin || !['https:', 'http:'].includes(parsed.protocol)) {
        const error = new Error('ADMIN_ORIGIN must contain only the scheme and hostname.');
        error.status = 503;
        throw error;
    }

    if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
        const error = new Error('ADMIN_ORIGIN must use HTTPS in production.');
        error.status = 503;
        throw error;
    }

    return origin;
}

function setAuthCookie(res, userId, authVersion = 0, claims = {}, {
    expiresIn = '2h',
    maxAge = 2 * 60 * 60 * 1000,
} = {}) {
    const token = jwt.sign(
        { sub: userId, ver: authVersion, ...claims },
        getJwtSecret(),
        { algorithm: 'HS256', expiresIn, issuer: 'hanvika-admin' },
    );

    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/admin',
        maxAge,
    });
}

function setPageClientAuthCookie(res, clientId, authVersion = 0) {
    const token = jwt.sign(
        { sub: clientId, ver: authVersion },
        getJwtSecret(),
        { algorithm: 'HS256', expiresIn: '2h', issuer: 'hanvika-page-client' },
    );

    res.cookie(PAGE_CLIENT_COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/admin/client',
        maxAge: 2 * 60 * 60 * 1000,
    });
}

function clearAuthCookie(res) {
    res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/admin',
    });
}

function clearPageClientAuthCookie(res) {
    res.clearCookie(PAGE_CLIENT_COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/admin/client',
    });
}

function verifyToken(token) {
    return jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
        issuer: 'hanvika-admin',
    });
}

function verifyPageClientToken(token) {
    return jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
        issuer: 'hanvika-page-client',
    });
}

function generateLoginCode() {
    return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
}

function generateTotpSecret() {
    const bytes = crypto.randomBytes(20);
    let bits = 0;
    let value = 0;
    let encoded = '';
    for (const byte of bytes) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            encoded += base32Alphabet[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) encoded += base32Alphabet[(value << (5 - bits)) & 31];
    return encoded;
}

function decodeBase32(secret) {
    const normalized = secret.replace(/=+$/, '').toUpperCase();
    if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) {
        throw new Error('Stored authenticator secret is invalid.');
    }

    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const character of normalized) {
        value = (value << 5) | base32Alphabet.indexOf(character);
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
}

function verifyTotpCode(secret, code, now = Date.now(), lastUsedStep = -1) {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
    const secretBytes = decodeBase32(secret);
    const currentStep = Math.floor(now / 30000);
    for (const step of [currentStep - 1, currentStep, currentStep + 1]) {
        if (step <= lastUsedStep || step < 0) continue;
        const counter = Buffer.alloc(8);
        counter.writeBigUInt64BE(BigInt(step));
        const digest = crypto.createHmac('sha1', secretBytes).update(counter).digest();
        const offset = digest[digest.length - 1] & 0x0f;
        const value = digest.readUInt32BE(offset) & 0x7fffffff;
        const expected = String(value % 1000000).padStart(6, '0');
        if (crypto.timingSafeEqual(Buffer.from(code), Buffer.from(expected))) return step;
    }
    return null;
}

function getTotpEncryptionKey() {
    const secret = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
    if (!secret || Buffer.byteLength(secret) < 32) {
        const error = new Error('ADMIN_TOTP_ENCRYPTION_KEY must be configured with at least 32 bytes.');
        error.status = 503;
        throw error;
    }
    return crypto.createHash('sha256')
        .update('hanvika-admin-totp-encryption:')
        .update(secret)
        .digest();
}

function encryptAdminSecret(secret) {
    if (typeof secret !== 'string' || secret.length === 0) {
        throw new Error('An admin secret must be a non-empty string.');
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getTotpEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
}

function decryptAdminSecret(encryptedSecret) {
    const parts = typeof encryptedSecret === 'string' ? encryptedSecret.split(':') : [];
    if (parts.length !== 4 || parts[0] !== 'v1') {
        throw new Error('Stored admin secret is invalid.');
    }
    const [, encodedIv, encodedTag, encodedCiphertext] = parts;
    if (!encodedIv || !encodedTag || !encodedCiphertext) {
        throw new Error('Stored admin secret is invalid.');
    }
    const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        getTotpEncryptionKey(),
        Buffer.from(encodedIv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
    return Buffer.concat([
        decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
        decipher.final(),
    ]).toString('utf8');
}

function encryptTotpSecret(secret) {
    return encryptAdminSecret(secret);
}

function decryptTotpSecret(encryptedSecret) {
    return decryptAdminSecret(encryptedSecret);
}

function generateAdminPushToken() {
    return crypto.randomBytes(32).toString('base64url');
}

function hashAdminPushToken(purpose, challengeId, token) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`admin-super-admin-push:${purpose}:${challengeId}:${token}`)
        .digest('hex');
}

function generateTotpRecoveryCodes(count = 10) {
    return Array.from({ length: count }, () => crypto.randomBytes(12).toString('hex'));
}

function hashTotpRecoveryCode(userId, code) {
    return crypto.createHmac('sha256', getTotpEncryptionKey())
        .update(`admin-totp-recovery:${userId}:${code.trim().toLowerCase()}`)
        .digest('hex');
}

function generateEmailVerificationToken() {
    return crypto.randomBytes(32).toString('base64url');
}

function generatePageClientLoginToken() {
    return crypto.randomBytes(32).toString('base64url');
}

function generateAdminLoginToken() {
    return crypto.randomBytes(32).toString('base64url');
}

function hashEmailVerificationToken(token) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`admin-email-verification:${token}`)
        .digest('hex');
}

function hashAdminLoginToken(token) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`admin-login:${token}`)
        .digest('hex');
}

function hashPageClientLoginToken(token) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`page-client-login:${token}`)
        .digest('hex');
}

function hashLoginCode(userId, code) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`${userId}:${code}`)
        .digest('hex');
}

function hashInvitationCode(email, code) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`admin-invitation:${email}:${code}`)
        .digest('hex');
}

function hashEmailChangeCode(userId, email, code) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`${userId}:${email}:${code}`)
        .digest('hex');
}

function getProtectedSuperAdminEmail() {
    const email = (process.env.ADMIN_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        const error = new Error('ADMIN_SUPER_ADMIN_EMAIL must be configured with the protected Super Admin email.');
        error.status = 503;
        throw error;
    }
    return email;
}

async function hashPassword(password) {
    if (typeof password !== 'string'
        || password.length < 12
        || password.length > 128
        || Buffer.byteLength(password, 'utf8') > 512) {
        throw new Error('Password must be 12 to 128 characters long.');
    }

    const salt = crypto.randomBytes(16);
    const derivedKey = await scrypt(password, salt, 64);
    return `scrypt$${salt.toString('hex')}$${derivedKey.toString('hex')}`;
}

async function verifyPassword(password, encodedHash) {
    if (typeof password !== 'string'
        || password.length > 128
        || Buffer.byteLength(password, 'utf8') > 512
        || typeof encodedHash !== 'string') {
        return false;
    }

    const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encodedHash);
    if (!match) {
        return false;
    }

    const salt = Buffer.from(match[1], 'hex');
    const storedKey = Buffer.from(match[2], 'hex');
    const candidateKey = await scrypt(password, salt, storedKey.length);
    return crypto.timingSafeEqual(candidateKey, storedKey);
}

module.exports = {
    COOKIE_NAME,
    PAGE_CLIENT_COOKIE_NAME,
    ROLES,
    clearAuthCookie,
    clearPageClientAuthCookie,
    generateAdminLoginToken,
    generateEmailVerificationToken,
    generateLoginCode,
    generatePageClientLoginToken,
    generateTotpRecoveryCodes,
    generateTotpSecret,
    hashAdminLoginToken,
    hashEmailChangeCode,
    hashInvitationCode,
    hashEmailVerificationToken,
    hashTotpRecoveryCode,
    decryptTotpSecret,
    decryptAdminSecret,
    encryptAdminSecret,
    encryptTotpSecret,
    generateAdminPushToken,
    getAdminOrigin,
    getJwtSecret,
    getProtectedSuperAdminEmail,
    hashAdminPushToken,
    hashLoginCode,
    hashPageClientLoginToken,
    hashPassword,
    setAuthCookie,
    setPageClientAuthCookie,
    verifyPassword,
    verifyTotpCode,
    verifyPageClientToken,
    verifyToken,
};
