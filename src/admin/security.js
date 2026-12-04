const crypto = require('node:crypto');
const { promisify } = require('node:util');
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'hanvika_admin_token';
const PAGE_CLIENT_COOKIE_NAME = 'hanvika_page_client_token';
const ROLES = ['super_admin', 'admin', 'editor', 'viewer'];
const scrypt = promisify(crypto.scrypt);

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

function setAuthCookie(res, userId, authVersion = 0) {
    const token = jwt.sign(
        { sub: userId, ver: authVersion },
        getJwtSecret(),
        { algorithm: 'HS256', expiresIn: '2h', issuer: 'hanvika-admin' },
    );

    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/admin',
        maxAge: 2 * 60 * 60 * 1000,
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

function hashEmailChangeCode(userId, email, code) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`${userId}:${email}:${code}`)
        .digest('hex');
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
    hashAdminLoginToken,
    hashEmailChangeCode,
    hashEmailVerificationToken,
    getAdminOrigin,
    getJwtSecret,
    hashLoginCode,
    hashPageClientLoginToken,
    hashPassword,
    setAuthCookie,
    setPageClientAuthCookie,
    verifyPassword,
    verifyPageClientToken,
    verifyToken,
};
