const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'hanvika_admin_token';
const ROLES = ['super_admin', 'admin', 'editor', 'viewer'];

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

function setAuthCookie(res, userId) {
    const token = jwt.sign(
        { sub: userId },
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

function clearAuthCookie(res) {
    res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/admin',
    });
}

function verifyToken(token) {
    return jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
        issuer: 'hanvika-admin',
    });
}

function generateLoginCode() {
    return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
}

function hashLoginCode(userId, code) {
    return crypto.createHmac('sha256', getJwtSecret())
        .update(`${userId}:${code}`)
        .digest('hex');
}

module.exports = {
    COOKIE_NAME,
    ROLES,
    clearAuthCookie,
    generateLoginCode,
    getAdminOrigin,
    getJwtSecret,
    hashLoginCode,
    setAuthCookie,
    verifyToken,
};
