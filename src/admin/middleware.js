const {
    COOKIE_NAME,
    PAGE_CLIENT_COOKIE_NAME,
    getAdminOrigin,
    verifyPageClientToken,
    verifyToken,
} = require('./security');
const { getPool } = require('./database');

function asyncHandler(handler) {
    return (req, res, next) => {
        Promise.resolve(handler(req, res, next)).catch(next);
    };
}

function cors(req, res, next) {
    const origin = req.get('origin');
    let allowedOrigin;
    try {
        allowedOrigin = getAdminOrigin();
    } catch (error) {
        return next(error);
    }

    if (origin && origin !== allowedOrigin) {
        return res.status(403).json({ error: 'Origin is not allowed.' });
    }

    if (origin === allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }

    if (req.method === 'OPTIONS') {
        return res.sendStatus(origin === allowedOrigin ? 204 : 403);
    }

    return next();
}

function requireSameOrigin(req, res, next) {
    try {
        if (req.get('origin') !== getAdminOrigin()) {
            return res.status(403).json({ error: 'A valid admin origin is required.' });
        }
        return next();
    } catch (error) {
        return next(error);
    }
}

const authenticate = asyncHandler(async (req, res, next) => {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (!token) {
        return res.status(401).json({ error: 'Authentication required.' });
    }

    let payload;
    try {
        payload = verifyToken(token);
    } catch {
        return res.status(401).json({ error: 'Session is invalid or expired.' });
    }

    const result = await getPool().query(
        'SELECT id, email, role, auth_version FROM admin_users WHERE id = $1 AND active = TRUE',
        [payload.sub],
    );
    const user = result.rows[0];
    if (!user) {
        return res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    }
    if ((Number.isSafeInteger(payload.ver) ? payload.ver : 0) !== user.auth_version) {
        return res.status(401).json({ error: 'Session is invalid or expired.' });
    }

    const roleResult = await getPool().query(
        'SELECT label, description, permissions FROM admin_roles WHERE name = $1',
        [user.role],
    );
    if (!roleResult.rows[0]) {
        const error = new Error('Admin roles are not configured. Run the admin database migrations.');
        error.status = 503;
        throw error;
    }

    req.adminUser = {
        id: user.id,
        email: user.email,
        role: user.role,
        roleLabel: roleResult.rows[0].label,
        roleDescription: roleResult.rows[0].description,
        permissions: roleResult.rows[0].permissions,
    };
    return next();
});

const authenticatePageClient = asyncHandler(async (req, res, next) => {
    const token = req.cookies && req.cookies[PAGE_CLIENT_COOKIE_NAME];
    if (!token) {
        return res.status(401).json({ error: 'Page client authentication required.' });
    }

    let payload;
    try {
        payload = verifyPageClientToken(token);
    } catch {
        return res.status(401).json({ error: 'Page client session is invalid or expired.' });
    }

    const result = await getPool().query(
        'SELECT id, email, auth_version FROM page_clients WHERE id = $1 AND active = TRUE',
        [payload.sub],
    );
    const client = result.rows[0];
    if (!client) {
        return res.status(401).json({ error: 'Page client account is inactive or no longer exists.' });
    }
    if ((Number.isSafeInteger(payload.ver) ? payload.ver : 0) !== client.auth_version) {
        return res.status(401).json({ error: 'Page client session is invalid or expired.' });
    }

    req.pageClientUser = {
        id: client.id,
        email: client.email,
    };
    return next();
});

function requirePermissions(...permissions) {
    return (req, res, next) => {
        const granted = req.adminUser?.permissions || [];
        if (!permissions.some((permission) => granted.includes(permission))) {
            return res.status(403).json({ error: 'Your role is not permitted to perform this action.' });
        }
        return next();
    };
}

module.exports = {
    asyncHandler,
    authenticate,
    authenticatePageClient,
    cors,
    requirePermissions,
    requireSameOrigin,
};
