const crypto = require('node:crypto');
const webPush = require('web-push');
const { getAdminOrigin } = require('./security');

const allowedPushHosts = new Set([
    'fcm.googleapis.com',
]);

function getVapidKeys() {
    const secret = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
    if (!secret || Buffer.byteLength(secret) < 32) {
        const error = new Error('ADMIN_TOTP_ENCRYPTION_KEY must be configured with at least 32 bytes.');
        error.status = 503;
        throw error;
    }

    const keyMaterial = Buffer.from(crypto.hkdfSync(
        'sha256',
        Buffer.from(secret, 'utf8'),
        Buffer.from('hanvika-admin-push-vapid-v1'),
        Buffer.from('p256-private-key'),
        32,
    ));
    const curveOrder = BigInt('0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551');
    const privateScalar = (BigInt(`0x${keyMaterial.toString('hex')}`) % (curveOrder - 1n)) + 1n;
    const privateBytes = Buffer.from(privateScalar.toString(16).padStart(64, '0'), 'hex');
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(privateBytes);

    return {
        publicKey: ecdh.getPublicKey(null, 'uncompressed').toString('base64url'),
        privateKey: ecdh.getPrivateKey().toString('base64url'),
    };
}

function normalizePushSubscription(subscription) {
    if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)) {
        const error = new Error('Register a valid mobile push subscription.');
        error.status = 400;
        throw error;
    }

    let endpoint;
    try {
        endpoint = new URL(subscription.endpoint);
    } catch {
        const error = new Error('Register a valid mobile push subscription.');
        error.status = 400;
        throw error;
    }

    const keys = subscription.keys;
    const p256dhBytes = typeof keys?.p256dh === 'string'
        && /^[A-Za-z0-9_-]+$/.test(keys.p256dh)
        ? Buffer.from(keys.p256dh, 'base64url')
        : Buffer.alloc(0);
    let validP256dh = false;
    if (p256dhBytes.length === 65 && p256dhBytes[0] === 4) {
        try {
            crypto.ECDH.convertKey(p256dhBytes, 'prime256v1');
            validP256dh = true;
        } catch {
            validP256dh = false;
        }
    }
    if (endpoint.protocol !== 'https:'
        || !allowedPushHosts.has(endpoint.hostname.toLowerCase())
        || endpoint.username
        || endpoint.password
        || endpoint.port
        || endpoint.hash
        || endpoint.href.length > 2048
        || !keys
        || !validP256dh
        || typeof keys.auth !== 'string'
        || !/^[A-Za-z0-9_-]+$/.test(keys.auth)
        || Buffer.from(keys.auth, 'base64url').length !== 16) {
        const error = new Error('Register a valid Android browser push subscription.');
        error.status = 400;
        throw error;
    }

    return {
        endpoint: endpoint.href,
        expirationTime: Number.isFinite(subscription.expirationTime) ? subscription.expirationTime : null,
        keys: {
            p256dh: keys.p256dh,
            auth: keys.auth,
        },
    };
}

function hashPushEndpoint(endpoint) {
    return crypto.createHash('sha256').update(endpoint).digest('hex');
}

async function sendPushNotification(subscription, payload) {
    const keys = getVapidKeys();
    const adminOrigin = getAdminOrigin();
    const vapidSubject = new URL(adminOrigin).protocol === 'https:'
        ? adminOrigin
        : `mailto:admin@${new URL(adminOrigin).hostname}`;
    webPush.setVapidDetails(vapidSubject, keys.publicKey, keys.privateKey);
    return webPush.sendNotification(subscription, JSON.stringify(payload), { TTL: 120 });
}

module.exports = {
    getVapidKeys,
    hashPushEndpoint,
    normalizePushSubscription,
    sendPushNotification,
};
