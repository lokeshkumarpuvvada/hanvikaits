const {
    COOKIE_NAME,
    PAGE_CLIENT_COOKIE_NAME,
    getAdminOrigin,
    verifyPageClientToken,
    verifyToken,
} = require('./security');
const { getPool } = require('./database');
const { isClientPortalRole, SUPER_ADMIN_ONLY_PERMISSIONS } = require('./roles');
const superAdminOnlyPermissionIds = new Set(SUPER_ADMIN_ONLY_PERMISSIONS);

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
        `SELECT id, email, role, auth_version, email_verified_at, email_verification_required,
                password_hash IS NOT NULL AS password_set, totp_enabled_at
         FROM admin_users
         WHERE id = $1 AND active = TRUE`,
        [payload.sub],
    );
    const user = result.rows[0];
    if (!user) {
        return res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    }
    if (user.email_verification_required && !user.email_verified_at) {
        return res.status(403).json({ error: 'Verify your email with a sign-in code before using the admin panel.' });
    }
    if ((Number.isSafeInteger(payload.ver) ? payload.ver : 0) !== user.auth_version) {
        return res.status(401).json({ error: 'Session is invalid or expired.' });
    }

    const isSuperAdmin = user.role === 'super_admin';
    const mfaSetupRequired = isSuperAdmin && !user.totp_enabled_at;
    const setupOnly = payload.mfaSetupOnly === true;
    const emailVerifiedForMfa = payload.mfaEmailVerified === true;
    if (isSuperAdmin && user.totp_enabled_at && payload.mfa !== true && !emailVerifiedForMfa) {
        return res.status(403).json({ error: 'Complete email and authenticator verification to sign in.' });
    }
    if (isSuperAdmin && !user.totp_enabled_at && !setupOnly) {
        return res.status(403).json({ error: 'Complete authenticator setup before using the admin panel.' });
    }
    if (emailVerifiedForMfa && (!isSuperAdmin
        || !user.totp_enabled_at
        || !['/auth/super-admin/verify-totp', '/auth/logout'].includes(req.path))) {
        return res.status(403).json({ error: 'Complete authenticator verification before using the admin panel.' });
    }
    if (setupOnly && (!mfaSetupRequired
        || !['/auth/me', '/auth/totp/setup', '/auth/totp/verify-setup', '/auth/logout'].includes(req.path))) {
        return res.status(403).json({ error: 'Complete authenticator setup before using the admin panel.' });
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
    const rolePermissions = roleResult.rows[0].permissions;
    const permissions = isSuperAdmin
        ? rolePermissions
        : rolePermissions.filter((permission) => !superAdminOnlyPermissionIds.has(permission));

    req.adminUser = {
        id: user.id,
        email: user.email,
        role: user.role,
        authVersion: user.auth_version,
        roleLabel: roleResult.rows[0].label,
        roleDescription: roleResult.rows[0].description,
        permissions,
        passwordSet: user.password_set,
        totpEnabled: Boolean(user.totp_enabled_at),
        mfaSetupRequired,
        mfaEmailVerified: emailVerifiedForMfa,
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
        `SELECT clients.id, clients.email, clients.auth_version,
                clients.admin_user_id AS "adminUserId",
                admins.id AS "adminId", admins.active AS "adminActive",
                admins.email_verified_at AS "emailVerifiedAt",
                admins.role, roles.permissions
         FROM page_clients AS clients
         LEFT JOIN admin_users AS admins ON admins.id = clients.admin_user_id
         LEFT JOIN admin_roles AS roles ON roles.name = admins.role
         WHERE clients.id = $1 AND clients.active = TRUE`,
        [payload.sub],
    );
    const client = result.rows[0];
    if (!client) {
        return res.status(401).json({ error: 'Page client account is inactive or no longer exists.' });
    }
    const isAdminTeam = Boolean(client.adminUserId);
    if (isAdminTeam && (!client.adminId || !client.adminActive
        || !client.emailVerifiedAt
        || !isClientPortalRole(client.role, client.permissions))) {
        return res.status(401).json({ error: 'Admin role does not allow client portal access.' });
    }
    if ((Number.isSafeInteger(payload.ver) ? payload.ver : 0) !== client.auth_version) {
        return res.status(401).json({ error: 'Page client session is invalid or expired.' });
    }

    req.pageClientUser = {
        id: client.id,
        email: client.email,
        isAdminTeam,
        adminUserId: isAdminTeam ? client.adminUserId : null,
        role: isAdminTeam ? client.role : null,
        permissions: isAdminTeam ? client.permissions : [],
    };
    return next();
});

function requirePermissions(...permissions) {
    return (req, res, next) => {
        const granted = req.adminUser?.permissions || [];
        const isSuperAdmin = req.adminUser?.role === 'super_admin';
        if (!permissions.some((permission) => granted.includes(permission)
            && (isSuperAdmin || !superAdminOnlyPermissionIds.has(permission)))) {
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
