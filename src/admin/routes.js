const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const siteData = require('../data/siteData');
const { withTransaction, writeAuditLog } = require('./audit');
const { createBackupCipher, startPgDump, streamPgDump } = require('./backup');
const {
    sanitizeContent,
    sanitizeHomeSectionVisibility,
    sanitizeToolsPage,
} = require('./content');
const { getPool } = require('./database');
const {
    getVapidKeys,
    hashPushEndpoint,
    normalizePushSubscription,
    sendPushNotification,
} = require('./push');
const {
    getMailConfig,
    sendAdminLoginLink: sendAdminLoginLinkEmail,
    sendAdminInvitationCode: sendInvitationCodeEmail,
    sendAdminVerificationLink: sendVerificationLinkEmail,
    sendEmailChangeCode,
    sendLoginCode,
} = require('./mailer');
const { getCustomDomain, sanitizePage, sanitizeTheme } = require('./pages');
const { createPageFromReference } = require('./page-import');
const {
    createPageFileSlug,
    handlePageFileUpload,
    MAX_PAGE_FILES_PER_PAGE,
    MAX_PAGE_PACKAGE_BYTES,
    normalizePageFileName,
    removePageFile,
    streamPageFile,
    streamPageFilePackage,
} = require('./page-files');
const pageClientRoutes = require('./page-client-routes');
const {
    checkAndSaveUptimeTarget,
    MAX_UPTIME_TARGETS,
    normalizeIntervalMinutes,
    normalizeUptimeTarget,
} = require('./uptime');
const {
    buildUpdateStatement,
    discoverResources,
    getResource,
    readResourceRows,
} = require('./schema');
const {
    asyncHandler,
    authenticate,
    requirePermissions,
    requireSameOrigin,
} = require('./middleware');
const {
    isClientPortalRole,
    normalizeRoleData,
    PERMISSION_CATALOG,
    SUPER_ADMIN_ONLY_PERMISSIONS,
} = require('./roles');
const {
    normalizeWorkflowInput,
    reviewPage,
    runReadOnlyDemoApi,
    WORKFLOW_TEMPLATES,
    workflowError,
} = require('./workflows');
const {
    COOKIE_NAME,
    PAGE_CLIENT_COOKIE_NAME,
    clearAuthCookie,
    decryptAdminSecret,
    encryptAdminSecret,
    generateAdminLoginToken,
    generateAdminPushToken,
    generateEmailVerificationToken,
    generateLoginCode,
    generateTotpRecoveryCodes,
    generateTotpSecret,
    hashAdminLoginToken,
    hashAdminPushToken,
    hashEmailChangeCode,
    hashInvitationCode,
    hashEmailVerificationToken,
    getAdminOrigin,
    getJwtSecret,
    getProtectedSuperAdminEmail,
    hashLoginCode,
    hashTotpRecoveryCode,
    hashPassword,
    decryptTotpSecret,
    encryptTotpSecret,
    verifyPassword,
    verifyToken,
    verifyTotpCode,
    setAuthCookie,
} = require('./security');

const router = express.Router();
const maxCodeAttempts = 5;
let backupInProgress = false;
const pageFilePackagesInProgress = new Set();
function canViewProtectedSuperAdminAccount(user, protectedEmail) {
    return user.role === 'super_admin' && user.email.toLowerCase() === protectedEmail;
}

async function hasRegisteredSuperAdminPushDevice(pool, userId) {
    const result = await pool.query(
        'SELECT EXISTS (SELECT 1 FROM admin_push_subscriptions WHERE user_id = $1) AS registered',
        [userId],
    );
    return result.rows[0]?.registered === true;
}

function requireCompleteSuperAdmin(req, res) {
    if (req.adminUser.role !== 'super_admin'
        || req.adminUser.mfaSetupRequired
        || req.adminUser.mfaEmailVerified) {
        res.status(403).json({ error: 'A verified Super Admin session is required.' });
        return false;
    }
    return true;
}

const otpRequestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many code requests. Try again in 15 minutes.' },
});
const pushRequestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many approval requests. Try again in 15 minutes.' },
});
const pushDecisionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many approval attempts. Try again later.' },
});
const pushPollLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 45,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many status checks. Try again shortly.' },
});
const otpVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many verification attempts. Try again in 15 minutes.' },
});
const totpLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many authenticator attempts. Try again in 15 minutes.' },
});
const passwordLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' },
});
const loginLinkRequestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in link requests. Try again in 15 minutes.' },
});
const loginLinkVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in link attempts. Try again in 15 minutes.' },
});
const pageImportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many page imports. Try again in 15 minutes.' },
});
const accountSecurityLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many account security changes. Try again in 15 minutes.' },
});
const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isPageFileSlug = (value) => /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{16}$/i.test(value);

const loadActivePageForFiles = asyncHandler(async (req, res, next) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    const result = await getPool().query(
        'SELECT id, slug, title, status FROM site_pages WHERE id = $1',
        [req.params.id],
    );
    const page = result.rows[0];
    if (!page || page.status === 'archived') {
        return res.status(404).json({ error: 'Page not found or archived.' });
    }
    req.pageFilePage = page;
    return next();
});

function pageClientError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function ensureAdminPageClient(client, user) {
    const roleResult = await client.query(
        'SELECT permissions FROM admin_roles WHERE name = $1',
        [user.role],
    );
    if (!roleResult.rows[0]) {
        const error = new Error('Admin roles are not configured. Run the admin database migrations.');
        error.status = 503;
        throw error;
    }
    if (!user.active || !user.email_verified_at
        || !isClientPortalRole(user.role, roleResult.rows[0].permissions)) {
        return false;
    }

    await client.query(
        `INSERT INTO page_clients (email, admin_user_id)
         VALUES ($1, $2)
         ON CONFLICT (email) DO UPDATE
         SET admin_user_id = EXCLUDED.admin_user_id,
             active = TRUE,
             auth_version = page_clients.auth_version + 1,
             updated_at = NOW()`,
        [user.email, user.id],
    );
    return true;
}

async function sendAdminLoginCode(pool, user, recipientEmail = user.email) {
    const mailConfig = getMailConfig();
    const code = generateLoginCode();
    const challengeId = await withTransaction(pool, async (client) => {
        const activeUser = await client.query(
            'SELECT id FROM admin_users WHERE id = $1 AND active = TRUE FOR UPDATE',
            [user.id],
        );
        if (!activeUser.rows[0]) return null;

        const recentChallenges = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM admin_login_otps
             WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '15 minutes'`,
            [user.id],
        );
        if (recentChallenges.rows[0].count >= 3) return null;

        await client.query(
            `UPDATE admin_login_otps SET consumed_at = NOW()
             WHERE user_id = $1 AND consumed_at IS NULL`,
            [user.id],
        );
        const created = await client.query(
            `INSERT INTO admin_login_otps (user_id, code_hash, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
             RETURNING id`,
            [user.id, hashLoginCode(user.id, code)],
        );
        await writeAuditLog(client, user.id, 'auth.otp_requested');
        return created.rows[0].id;
    });

    if (!challengeId) return false;
    try {
        await sendLoginCode(mailConfig, recipientEmail, code);
    } catch (error) {
        await pool.query(
            'UPDATE admin_login_otps SET consumed_at = NOW() WHERE id = $1 AND consumed_at IS NULL',
            [challengeId],
        );
        console.error('Admin sign-in code email delivery failed:', error);
        const providerReason = typeof error.message === 'string'
            ? error.message.slice(0, 300)
            : '';
        const deliveryError = new Error(providerReason
            ? `Could not send the sign-in code: ${providerReason}`
            : 'Could not send the sign-in code. Check the email provider settings and try again.');
        deliveryError.status = 503;
        throw deliveryError;
    }
    return true;
}

async function sendAdminLoginLink(pool, user, mailConfig, adminOrigin) {
    const token = generateAdminLoginToken();
    const tokenHash = hashAdminLoginToken(token);
    const linkId = await withTransaction(pool, async (client) => {
        const activeUser = await client.query(
            'SELECT id FROM admin_users WHERE id = $1 AND active = TRUE FOR UPDATE',
            [user.id],
        );
        if (!activeUser.rows[0]) return null;

        const recentLinks = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM admin_login_links
             WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '15 minutes'`,
            [user.id],
        );
        if (recentLinks.rows[0].count >= 3) return null;

        await client.query(
            `UPDATE admin_login_links SET consumed_at = NOW()
             WHERE user_id = $1 AND consumed_at IS NULL`,
            [user.id],
        );
        const created = await client.query(
            `INSERT INTO admin_login_links (user_id, token_hash, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
             RETURNING id`,
            [user.id, tokenHash],
        );
        await writeAuditLog(client, user.id, 'auth.login_link_requested');
        return created.rows[0].id;
    });

    if (!linkId) return false;

    const adminPath = process.env.NODE_ENV === 'production' ? '/admin' : '';
    const loginUrl = `${adminOrigin}${adminPath}/verify-login#token=${token}`;
    try {
        await sendAdminLoginLinkEmail(mailConfig, user.email, loginUrl);
    } catch (error) {
        await pool.query(
            'UPDATE admin_login_links SET consumed_at = NOW() WHERE id = $1 AND consumed_at IS NULL',
            [linkId],
        );
        console.error('Admin sign-in link email delivery failed:', error);
        return false;
    }

    return true;
}

async function sendAdminVerificationLink(pool, user) {
    const mailConfig = getMailConfig();
    const token = generateEmailVerificationToken();
    const adminPath = process.env.NODE_ENV === 'production' ? '/admin' : '';
    const verificationUrl = `${getAdminOrigin()}${adminPath}/verify-email#token=${token}`;
    const result = await withTransaction(pool, async (client) => {
        const activeUser = await client.query(
            'SELECT id, email_verified_at FROM admin_users WHERE id = $1 AND active = TRUE FOR UPDATE',
            [user.id],
        );
        if (!activeUser.rows[0] || activeUser.rows[0].email_verified_at) {
            return 'already_verified';
        }

        const recentLinks = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM admin_email_verification_tokens
             WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '15 minutes'`,
            [user.id],
        );
        if (recentLinks.rows[0].count >= 3) return 'rate_limited';

        await client.query(
            `UPDATE admin_email_verification_tokens SET consumed_at = NOW()
             WHERE user_id = $1 AND consumed_at IS NULL`,
            [user.id],
        );
        const created = await client.query(
            `INSERT INTO admin_email_verification_tokens (user_id, token_hash, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '24 hours')
             RETURNING id`,
            [user.id, hashEmailVerificationToken(token)],
        );
        await writeAuditLog(client, user.id, 'auth.verification_link_requested');
        return created.rows[0] ? 'created' : 'rate_limited';
    });

    if (result !== 'created') return result;
    try {
        await sendVerificationLinkEmail(mailConfig, user.email, verificationUrl);
    } catch (error) {
        await pool.query(
            `UPDATE admin_email_verification_tokens SET consumed_at = NOW()
             WHERE token_hash = $1 AND consumed_at IS NULL`,
            [hashEmailVerificationToken(token)],
        );
        console.error('Admin email verification link delivery failed:', error);
        const deliveryError = new Error('Could not send the verification link. Check the email provider settings and try again.');
        deliveryError.status = 503;
        throw deliveryError;
    }
    return 'sent';
}

async function sendAdminInvitationCode(pool, { email, role, invitedBy }) {
    const mailConfig = getMailConfig();
    const code = generateLoginCode();
    const adminPath = process.env.NODE_ENV === 'production' ? '/admin' : '';
    const verificationUrl = `${getAdminOrigin()}${adminPath}/verify-email?email=${encodeURIComponent(email)}`;
    const result = await withTransaction(pool, async (client) => {
        const existingUser = await client.query(
            'SELECT id FROM admin_users WHERE email = $1 FOR UPDATE',
            [email],
        );
        if (existingUser.rows[0]) return 'already_exists';

        const recentLinks = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM admin_user_invitations
             WHERE email = $1 AND created_at >= NOW() - INTERVAL '15 minutes'`,
            [email],
        );
        if (recentLinks.rows[0].count >= 3) return 'rate_limited';

        const created = await client.query(
            `INSERT INTO admin_user_invitations
                (email, role, invited_by, token_hash, code_hash, attempts, expires_at)
             VALUES ($1, $2, $3, NULL, $4, 0, NOW() + INTERVAL '10 minutes')
             ON CONFLICT (email) DO UPDATE
             SET role = EXCLUDED.role,
                 invited_by = EXCLUDED.invited_by,
                 token_hash = NULL,
                 code_hash = EXCLUDED.code_hash,
                 attempts = 0,
                 created_at = NOW(),
                 expires_at = EXCLUDED.expires_at,
                 consumed_at = NULL
             RETURNING id`,
            [email, role, invitedBy, hashInvitationCode(email, code)],
        );
        await writeAuditLog(client, invitedBy, 'user.invitation_requested', {
            email,
            role,
        });
        return created.rows[0] ? 'created' : 'rate_limited';
    });

    if (result !== 'created') return result;
    try {
        await sendInvitationCodeEmail(mailConfig, email, code, verificationUrl);
    } catch (error) {
        await pool.query(
            `UPDATE admin_user_invitations SET consumed_at = NOW()
             WHERE email = $1 AND code_hash = $2 AND consumed_at IS NULL`,
            [email, hashInvitationCode(email, code)],
        );
        console.error('Admin invitation email delivery failed:', error);
        const deliveryError = new Error('Could not send the verification code. Check the email provider settings and try again.');
        deliveryError.status = 503;
        throw deliveryError;
    }
    return 'sent';
}

function normalizePageClientAssignments(value, { allowEmpty = false } = {}) {
    if (!Array.isArray(value) || value.length > 100 || (!allowEmpty && value.length === 0)) {
        throw pageClientError(`Choose between ${allowEmpty ? 0 : 1} and 100 pages to assign.`);
    }

    const assignments = value.map((assignment) => {
        if (!assignment || typeof assignment !== 'object' || Array.isArray(assignment)
            || Object.keys(assignment).some((key) => !['pageId', 'editContent', 'editLayout', 'editIdentity'].includes(key))
            || !isUuid(assignment.pageId)
            || typeof assignment.editContent !== 'boolean'
            || typeof assignment.editLayout !== 'boolean'
            || typeof assignment.editIdentity !== 'boolean'
            || !(assignment.editContent || assignment.editLayout || assignment.editIdentity)) {
            throw pageClientError('Each page assignment needs a valid page and at least one edit permission.');
        }
        return {
            pageId: assignment.pageId,
            editContent: assignment.editContent,
            editLayout: assignment.editLayout,
            editIdentity: assignment.editIdentity,
        };
    });

    if (new Set(assignments.map((assignment) => assignment.pageId)).size !== assignments.length) {
        throw pageClientError('A page can only be assigned once to each client.');
    }
    return assignments;
}

async function validatePageClientAssignments(client, assignments) {
    if (assignments.length === 0) return [];
    const result = await client.query(
        `SELECT id, page_type AS "pageType"
         FROM site_pages
         WHERE id = ANY($1::uuid[]) AND status <> 'archived'`,
        [assignments.map((assignment) => assignment.pageId)],
    );
    if (result.rows.length !== assignments.length) {
        throw pageClientError('One or more selected pages no longer exist or are archived.', 409);
    }
    const pageTypes = new Map(result.rows.map((page) => [page.id, page.pageType]));
    if (assignments.some((assignment) => assignment.editLayout
        && pageTypes.get(assignment.pageId) !== 'standalone')) {
        throw pageClientError('Only standalone pages can grant header and footer editing.');
    }
    return result.rows;
}

async function insertPageClientAssignments(client, clientId, assignments, grantedBy) {
    for (const assignment of assignments) {
        await client.query(
            `INSERT INTO page_client_access
                 (client_id, page_id, edit_content, edit_layout, edit_identity, granted_by)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
                clientId,
                assignment.pageId,
                assignment.editContent,
                assignment.editLayout,
                assignment.editIdentity,
                grantedBy,
            ],
        );
    }
}

router.use((req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        return requireSameOrigin(req, res, next);
    }
    return next();
});
router.use('/client', pageClientRoutes);

router.post('/auth/password', passwordLoginLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const invalidCredentials = () => res.status(401).json({ error: 'Invalid email or password.' });

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || email.length > 254
        || password.length === 0
        || password.length > 128
        || Buffer.byteLength(password, 'utf8') > 512) {
        return invalidCredentials();
    }

    const pool = getPool();
    const result = await pool.query(
        `SELECT id, email, role, password_hash, auth_version, email_verified_at,
                email_verification_required
         FROM admin_users WHERE email = $1 AND active = TRUE`,
        [email],
    );
    const user = result.rows[0];
    if (user && user.role === 'super_admin') {
        await pool.query(
            `INSERT INTO security_logs (actor_id, event, details)
             VALUES ($1, 'auth.password_login_failed', '{}'::jsonb)`,
            [user.id],
        );
        return invalidCredentials();
    }
    const passwordMatches = user && user.password_hash
        ? await verifyPassword(password, user.password_hash)
        : false;

    if (!passwordMatches) {
        if (user) {
            await pool.query(
                `INSERT INTO security_logs (actor_id, event, details)
                 VALUES ($1, 'auth.password_login_failed', '{}'::jsonb)`,
                [user.id],
            );
        }
        return invalidCredentials();
    }
    if (user.email_verification_required && !user.email_verified_at) {
        return res.status(403).json({ error: 'Verify your email with a one-time email code before signing in.' });
    }

    await pool.query(
        `INSERT INTO security_logs (actor_id, event, details)
         VALUES ($1, 'auth.password_login_succeeded', '{}'::jsonb)`,
        [user.id],
    );
    setAuthCookie(res, user.id, user.auth_version);
    return res.json({
        user: {
            id: user.id,
            email: user.email,
            role: user.role,
        },
    });
}));

router.get('/auth/super-admin/push/public-key', authenticate, (req, res, next) => {
    if (!requireCompleteSuperAdmin(req, res)) return;
    try {
        return res.json({ publicKey: getVapidKeys().publicKey });
    } catch (error) {
        return next(error);
    }
});

router.get('/auth/super-admin/push/devices', authenticate, asyncHandler(async (req, res) => {
    if (!requireCompleteSuperAdmin(req, res)) return;
    const result = await getPool().query(
        `SELECT id, created_at AS "createdAt", updated_at AS "registeredAt",
                registered_ip AS "registeredIp", registered_user_agent AS "registeredUserAgent",
                last_approved_at AS "lastApprovedAt", last_approved_ip AS "lastApprovedIp",
                last_approved_user_agent AS "lastApprovedUserAgent"
         FROM admin_push_subscriptions
         WHERE user_id = $1
         ORDER BY updated_at DESC, created_at DESC`,
        [req.adminUser.id],
    );
    return res.json({ devices: result.rows });
}));

router.post('/auth/super-admin/push/devices', authenticate, asyncHandler(async (req, res) => {
    if (!requireCompleteSuperAdmin(req, res)) return;
    const subscription = normalizePushSubscription(req.body.subscription);
    const endpointHash = hashPushEndpoint(subscription.endpoint);
    const pool = getPool();
    const result = await withTransaction(pool, async (client) => {
        const account = await client.query(
            `SELECT id
             FROM admin_users
             WHERE id = $1 AND role = 'super_admin' AND active = TRUE
             FOR UPDATE`,
            [req.adminUser.id],
        );
        if (!account.rows[0]) return { status: 403 };

        const existing = await client.query(
            `SELECT id FROM admin_push_subscriptions
             WHERE user_id = $1 AND endpoint_hash = $2`,
            [req.adminUser.id, endpointHash],
        );
        if (!existing.rows[0]) {
            const count = await client.query(
                'SELECT COUNT(*)::integer AS count FROM admin_push_subscriptions WHERE user_id = $1',
                [req.adminUser.id],
            );
            if (count.rows[0].count >= 5) return { status: 409 };
        }

        const deviceId = existing.rows[0]?.id || crypto.randomUUID();
        const registrationIp = req.ip || null;
        const registrationUserAgent = (req.get('user-agent') || '').slice(0, 512) || null;
        await client.query(
            `INSERT INTO admin_push_subscriptions
                (id, user_id, endpoint_hash, subscription_encrypted,
                    registered_ip, registered_user_agent)
                VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (user_id, endpoint_hash)
             DO UPDATE SET subscription_encrypted = EXCLUDED.subscription_encrypted,
                           registered_ip = EXCLUDED.registered_ip,
                           registered_user_agent = EXCLUDED.registered_user_agent,
                           updated_at = NOW()`,
            [
                deviceId,
                req.adminUser.id,
                endpointHash,
                encryptAdminSecret(JSON.stringify(subscription)),
                registrationIp,
                registrationUserAgent,
            ],
        );
        await writeAuditLog(client, req.adminUser.id, 'auth.super_admin_push_device_registered', {
            deviceId,
            ip: registrationIp,
            userAgent: registrationUserAgent,
        });
        const registered = await client.query(
            'SELECT COUNT(*)::integer AS count FROM admin_push_subscriptions WHERE user_id = $1',
            [req.adminUser.id],
        );
        return { status: 200, count: registered.rows[0].count };
    });

    if (result.status === 403) {
        return res.status(403).json({ error: 'A verified Super Admin session is required.' });
    }
    if (result.status === 409) {
        return res.status(409).json({ error: 'The maximum number of trusted phones is already registered.' });
    }
    return res.status(201).json({ count: result.count });
}));

router.delete('/auth/super-admin/push/devices/:deviceId', authenticate, asyncHandler(async (req, res) => {
    if (!requireCompleteSuperAdmin(req, res)) return;
    if (!isUuid(req.params.deviceId)) {
        return res.status(400).json({ error: 'Trusted phone ID is invalid.' });
    }

    const result = await withTransaction(getPool(), async (client) => {
        const account = await client.query(
            `SELECT id
             FROM admin_users
             WHERE id = $1 AND role = 'super_admin' AND active = TRUE
             FOR UPDATE`,
            [req.adminUser.id],
        );
        if (!account.rows[0]) return { status: 403 };

        const devices = await client.query(
            `SELECT id
             FROM admin_push_subscriptions
             WHERE user_id = $1
             ORDER BY created_at
             FOR UPDATE`,
            [req.adminUser.id],
        );
        if (!devices.rows.some((device) => device.id === req.params.deviceId)) {
            return { status: 404 };
        }
        if (devices.rows.length <= 1) return { status: 409 };

        await client.query(
            'DELETE FROM admin_push_subscriptions WHERE id = $1 AND user_id = $2',
            [req.params.deviceId, req.adminUser.id],
        );
        await writeAuditLog(client, req.adminUser.id, 'auth.super_admin_push_device_removed');
        return { status: 200, count: devices.rows.length - 1 };
    });

    if (result.status === 403) {
        return res.status(403).json({ error: 'A verified Super Admin session is required.' });
    }
    if (result.status === 404) {
        return res.status(404).json({ error: 'Trusted phone not found.' });
    }
    if (result.status === 409) {
        return res.status(409).json({ error: 'Register another trusted phone before removing the last one.' });
    }
    return res.json({ count: result.count });
}));

router.post('/auth/super-admin/push/request', pushRequestLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const protectedEmail = getProtectedSuperAdminEmail();
    const pool = getPool();
    const accountResult = await pool.query(
        `SELECT id, auth_version
         FROM admin_users
         WHERE lower(email) = $1 AND role = 'super_admin' AND active = TRUE`,
        [protectedEmail],
    );
    const account = accountResult.rows[0];
    if (!account) return res.json({ mode: 'bootstrap' });

    const subscriptionsResult = await pool.query(
        `SELECT id, subscription_encrypted
         FROM admin_push_subscriptions
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 5`,
        [account.id],
    );
    if (subscriptionsResult.rows.length === 0) return res.json({ mode: 'bootstrap' });

    const challengeId = crypto.randomUUID();
    const approvalToken = generateAdminPushToken();
    const pollingToken = generateAdminPushToken();
    await pool.query(
        `DELETE FROM admin_push_login_challenges
         WHERE expires_at < NOW() - INTERVAL '1 day'`,
    );
    await pool.query(
        `INSERT INTO admin_push_login_challenges
            (id, user_id, auth_version, approval_token_hash, polling_token_hash, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, 'pending', NOW() + INTERVAL '2 minutes')`,
        [
            challengeId,
            account.id,
            account.auth_version,
            hashAdminPushToken('approval', challengeId, approvalToken),
            hashAdminPushToken('polling', challengeId, pollingToken),
        ],
    );

    let delivered = 0;
    const expiredSubscriptions = [];
    for (const row of subscriptionsResult.rows) {
        const subscription = JSON.parse(decryptAdminSecret(row.subscription_encrypted));
        try {
            await sendPushNotification(subscription, {
                type: 'super-admin-login',
                challengeId,
                approvalToken,
                deviceId: row.id,
            });
            delivered += 1;
        } catch (error) {
            if (error.statusCode === 404 || error.statusCode === 410) {
                expiredSubscriptions.push(row.id);
            } else {
                console.error('Admin push delivery failed:', {
                    statusCode: Number.isInteger(error.statusCode) ? error.statusCode : null,
                });
            }
        }
    }

    if (expiredSubscriptions.length) {
        await pool.query(
            'DELETE FROM admin_push_subscriptions WHERE id = ANY($1::uuid[])',
            [expiredSubscriptions],
        );
    }
    if (delivered === 0) {
        await pool.query('DELETE FROM admin_push_login_challenges WHERE id = $1', [challengeId]);
        const error = new Error('Registered phone approval is unavailable. Try again shortly.');
        error.status = 503;
        throw error;
    }

    return res.json({
        mode: 'push',
        challengeId,
        pollingToken,
        expiresInSeconds: 120,
    });
}));

router.post('/auth/super-admin/push/decision', pushDecisionLimiter, asyncHandler(async (req, res) => {
    const challengeId = typeof req.body.challengeId === 'string' ? req.body.challengeId : '';
    const approvalToken = typeof req.body.approvalToken === 'string' ? req.body.approvalToken : '';
    const deviceId = typeof req.body.deviceId === 'string' ? req.body.deviceId : '';
    const hasDeviceId = Boolean(deviceId);
    const approved = req.body.approved === true;
    if (!isUuid(challengeId)
        || (hasDeviceId && !isUuid(deviceId))
        || !/^[A-Za-z0-9_-]{43}$/.test(approvalToken)
        || typeof req.body.approved !== 'boolean') {
        return res.json({ status: 'expired' });
    }

    const result = await withTransaction(getPool(), async (client) => {
        const challenge = await client.query(
            `SELECT id, user_id
             FROM admin_push_login_challenges
             WHERE id = $1 AND approval_token_hash = $2
               AND status = 'pending' AND expires_at > NOW()
               AND consumed_at IS NULL
             FOR UPDATE`,
            [challengeId, hashAdminPushToken('approval', challengeId, approvalToken)],
        );
        if (!challenge.rows[0]) return false;
        if (hasDeviceId) {
            const approvingDevice = await client.query(
                `SELECT id
                 FROM admin_push_subscriptions
                 WHERE id = $1 AND user_id = $2
                 FOR UPDATE`,
                [deviceId, challenge.rows[0].user_id],
            );
            if (!approvingDevice.rows[0]) return false;
        }
        if (approved && hasDeviceId) {
            await client.query(
                `UPDATE admin_push_subscriptions
                 SET last_approved_at = NOW(), last_approved_ip = $3,
                     last_approved_user_agent = $4
                 WHERE id = $1 AND user_id = $2`,
                [
                    deviceId,
                    challenge.rows[0].user_id,
                    req.ip || null,
                    (req.get('user-agent') || '').slice(0, 512) || null,
                ],
            );
        }
        await client.query(
            `UPDATE admin_push_login_challenges
             SET status = $1, responded_at = NOW()
             WHERE id = $2`,
            [approved ? 'approved' : 'rejected', challengeId],
        );
        await writeAuditLog(
            client,
            challenge.rows[0].user_id,
            approved ? 'auth.super_admin_push_approved' : 'auth.super_admin_push_rejected',
            {
                ...(hasDeviceId ? { deviceId } : {}),
                ip: req.ip || null,
                userAgent: (req.get('user-agent') || '').slice(0, 512) || null,
            },
        );
        return true;
    });
    return res.json({ status: result ? (approved ? 'approved' : 'rejected') : 'expired' });
}));

router.post('/auth/super-admin/push/status', pushPollLimiter, asyncHandler(async (req, res) => {
    const challengeId = typeof req.body.challengeId === 'string' ? req.body.challengeId : '';
    const pollingToken = typeof req.body.pollingToken === 'string' ? req.body.pollingToken : '';
    if (!isUuid(challengeId)
        || !/^[A-Za-z0-9_-]{43}$/.test(pollingToken)) {
        return res.json({ status: 'expired' });
    }

    const protectedEmail = getProtectedSuperAdminEmail();
    const result = await withTransaction(getPool(), async (client) => {
        const challenge = await client.query(
            `SELECT challenges.user_id, challenges.auth_version, challenges.status,
                    users.email, users.role, users.active, users.auth_version AS current_auth_version
             FROM admin_push_login_challenges AS challenges
             JOIN admin_users AS users ON users.id = challenges.user_id
             WHERE challenges.id = $1
               AND challenges.polling_token_hash = $2
               AND challenges.expires_at > NOW()
               AND challenges.consumed_at IS NULL
             FOR UPDATE OF challenges, users`,
            [challengeId, hashAdminPushToken('polling', challengeId, pollingToken)],
        );
        const row = challenge.rows[0];
        if (!row) return { status: 'expired' };
        if (row.status === 'pending') return { status: 'pending' };
        if (row.status === 'rejected') return { status: 'rejected' };
        if (!row.active
            || row.role !== 'super_admin'
            || row.email.toLowerCase() !== protectedEmail
            || row.auth_version !== row.current_auth_version) {
            await client.query(
                'UPDATE admin_push_login_challenges SET consumed_at = NOW() WHERE id = $1',
                [challengeId],
            );
            return { status: 'expired' };
        }

        await client.query(
            'UPDATE admin_push_login_challenges SET consumed_at = NOW() WHERE id = $1',
            [challengeId],
        );
        await writeAuditLog(client, row.user_id, 'auth.super_admin_push_login_succeeded');
        return { status: 'approved', userId: row.user_id, authVersion: row.current_auth_version };
    });
    if (result.status === 'approved') {
        setAuthCookie(res, result.userId, result.authVersion, { mfa: true });
    }
    return res.json({ status: result.status });
}));

router.post('/auth/super-admin/request-code', otpRequestLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const protectedEmail = getProtectedSuperAdminEmail();
    const pool = getPool();
    const result = await pool.query(
        `SELECT id, email, role
         FROM admin_users
         WHERE email = $1 AND role = 'super_admin' AND active = TRUE`,
        [protectedEmail],
    );
    if (result.rows[0]) {
        if (await hasRegisteredSuperAdminPushDevice(pool, result.rows[0].id)) {
            return res.status(409).json({ error: 'Approve sign-in from a registered Android phone.' });
        }
        await sendAdminLoginCode(pool, result.rows[0], protectedEmail);
    }

    return res.status(202).json({
        message: 'If the protected Super Admin account is available, a sign-in code has been sent.',
    });
}));

router.post('/auth/super-admin/verify-email-code', otpVerifyLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const protectedEmail = getProtectedSuperAdminEmail();
    const pool = getPool();
    const protectedAccount = await pool.query(
        `SELECT id FROM admin_users
         WHERE email = $1 AND role = 'super_admin' AND active = TRUE`,
        [protectedEmail],
    );
    if (protectedAccount.rows[0]
        && await hasRegisteredSuperAdminPushDevice(pool, protectedAccount.rows[0].id)) {
        return res.status(403).json({ error: 'Approve sign-in from a registered Android phone.' });
    }

    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const invalidCode = () => res.status(401).json({ error: 'Invalid or expired sign-in code.' });
    if (!/^\d{6}$/.test(code)) return invalidCode();

    const result = await pool.query(
        `SELECT otp.id, otp.code_hash, users.id AS user_id, users.role
         FROM admin_login_otps AS otp
         JOIN admin_users AS users ON users.id = otp.user_id
         WHERE users.email = $1 AND users.role = 'super_admin' AND users.active = TRUE
           AND otp.consumed_at IS NULL AND otp.expires_at > NOW()
           AND otp.attempts < $2
         ORDER BY otp.created_at DESC
         LIMIT 1`,
        [protectedEmail, maxCodeAttempts],
    );
    const challenge = result.rows[0];
    if (!challenge) return invalidCode();

    const candidateHash = Buffer.from(hashLoginCode(challenge.user_id, code), 'hex');
    const storedHash = Buffer.from(challenge.code_hash, 'hex');
    const codeMatches = candidateHash.length === storedHash.length
        && crypto.timingSafeEqual(candidateHash, storedHash);
    if (!codeMatches) {
        await pool.query(
            `UPDATE admin_login_otps
             SET attempts = attempts + 1,
                 consumed_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE consumed_at END
             WHERE id = $1 AND consumed_at IS NULL
               AND expires_at > NOW() AND attempts < $2`,
            [challenge.id, maxCodeAttempts],
        );
        await pool.query(
            `INSERT INTO security_logs (actor_id, event, details)
             VALUES ($1, 'auth.otp_failed', $2::jsonb)`,
            [challenge.user_id, JSON.stringify({ factor: 'email' })],
        );
        return invalidCode();
    }

    const authenticatedUser = await withTransaction(pool, async (client) => {
        const locked = await client.query(
            `SELECT otp.id, users.id AS user_id, users.email, users.role,
                    users.active, users.auth_version, users.email_verified_at,
                    users.email_verification_required, users.totp_enabled_at
             FROM admin_login_otps AS otp
             JOIN admin_users AS users ON users.id = otp.user_id
             WHERE otp.id = $1 AND users.id = $2 AND users.email = $3
               AND users.role = 'super_admin' AND users.active = TRUE
               AND otp.code_hash = $4 AND otp.consumed_at IS NULL
               AND otp.expires_at > NOW() AND otp.attempts < $5
             FOR UPDATE OF otp, users`,
            [
                challenge.id,
                challenge.user_id,
                protectedEmail,
                hashLoginCode(challenge.user_id, code),
                maxCodeAttempts,
            ],
        );
        if (!locked.rows[0]) return null;

        const consumed = await client.query(
            `UPDATE admin_login_otps
             SET consumed_at = NOW()
             WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW()
               AND attempts < $2
             RETURNING id`,
            [challenge.id, maxCodeAttempts],
        );
        if (!consumed.rows[0]) return null;

        const verified = await client.query(
            `UPDATE admin_users
             SET email_verified_at = COALESCE(email_verified_at, NOW()),
                 email_verification_required = FALSE
             WHERE id = $1 AND active = TRUE
             RETURNING id, email, role, active, auth_version, email_verified_at,
                       email_verification_required, totp_enabled_at`,
            [challenge.user_id],
        );
        const user = verified.rows[0];
        if (!user) return null;
        await ensureAdminPageClient(client, user);
        await writeAuditLog(client, user.id, 'auth.email_factor_succeeded');
        return user;
    });
    if (!authenticatedUser) return invalidCode();

    if (authenticatedUser.totp_enabled_at) {
        setAuthCookie(
            res,
            authenticatedUser.id,
            authenticatedUser.auth_version,
            { mfaEmailVerified: true },
            { expiresIn: '5m', maxAge: 5 * 60 * 1000 },
        );
        return res.json({ nextStep: 'authenticator' });
    }

    setAuthCookie(
        res,
        authenticatedUser.id,
        authenticatedUser.auth_version,
        { mfaSetupOnly: true },
    );
    return res.json({ nextStep: 'authenticator-setup' });
}));

router.post('/auth/request-link', loginLinkRequestLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const mailConfig = getMailConfig();
    const adminOrigin = getAdminOrigin();
    const pool = getPool();
    const result = await pool.query(
        'SELECT id, email, role FROM admin_users WHERE email = $1 AND active = TRUE',
        [email],
    );
    if (result.rows[0] && result.rows[0].role !== 'super_admin') {
        await sendAdminLoginLink(pool, result.rows[0], mailConfig, adminOrigin);
    }

    return res.status(202).json({
        message: 'If this email belongs to an active admin, a secure sign-in link has been sent. Check your inbox and spam folder. If no email arrives, contact another administrator.',
    });
}));

router.post('/auth/verify-link', loginLinkVerifyLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
    const invalidLink = () => res.status(401).json({
        error: 'This sign-in link is invalid, expired, or already used.',
    });
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return invalidLink();

    const pool = getPool();
    const tokenHash = hashAdminLoginToken(token);
    const result = await pool.query(
        `SELECT link.id, link.user_id
         FROM admin_login_links AS link
         JOIN admin_users AS users ON users.id = link.user_id
         WHERE link.token_hash = $1 AND users.active = TRUE
           AND users.role <> 'super_admin'
           AND link.consumed_at IS NULL AND link.expires_at > NOW()
         LIMIT 1`,
        [tokenHash],
    );
    const challenge = result.rows[0];
    if (!challenge) return invalidLink();

    const authenticatedUser = await withTransaction(pool, async (client) => {
        const lockedUser = await client.query(
            `SELECT id, email, role, auth_version
             FROM admin_users
             WHERE id = $1 AND active = TRUE
             FOR UPDATE`,
            [challenge.user_id],
        );
        if (!lockedUser.rows[0]) return null;

        const activeLink = await client.query(
            `SELECT id
             FROM admin_login_links
             WHERE id = $1 AND user_id = $2 AND token_hash = $3
               AND consumed_at IS NULL AND expires_at > NOW()
             FOR UPDATE`,
            [challenge.id, challenge.user_id, tokenHash],
        );
        if (!activeLink.rows[0]) return null;

        const consumed = await client.query(
            `UPDATE admin_login_links
             SET consumed_at = NOW()
             WHERE id = $1 AND user_id = $2 AND token_hash = $3
               AND consumed_at IS NULL AND expires_at > NOW()
             RETURNING id`,
            [challenge.id, challenge.user_id, tokenHash],
        );
        if (!consumed.rows[0]) return null;

        const verified = await client.query(
            `UPDATE admin_users
             SET email_verified_at = COALESCE(email_verified_at, NOW()),
                 email_verification_required = FALSE
             WHERE id = $1 AND active = TRUE
             RETURNING id, email, role, active, auth_version, email_verified_at,
                       email_verification_required`,
            [challenge.user_id],
        );
        const user = verified.rows[0];
        if (!user) return null;

        await ensureAdminPageClient(client, user);
        await writeAuditLog(client, user.id, 'auth.login_link_succeeded');
        return user;
    });
    if (!authenticatedUser) return invalidLink();

    setAuthCookie(
        res,
        authenticatedUser.id,
        authenticatedUser.auth_version,
        authenticatedUser.role === 'super_admin' ? { mfaSetupOnly: true } : {},
    );
    return res.json({
        user: {
            id: authenticatedUser.id,
            email: authenticatedUser.email,
            role: authenticatedUser.role,
        },
    });
}));

router.post('/auth/request-code', otpRequestLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const pool = getPool();
    const result = await pool.query(
        'SELECT id, email, role, totp_enabled_at FROM admin_users WHERE email = $1 AND active = TRUE',
        [email],
    );
    const user = result.rows[0];

    if (!user) {
        return res.status(202).json({
            message: 'If this email belongs to an active admin, a sign-in code has been sent.',
        });
    }

    if (user.role === 'super_admin') {
        return res.status(403).json({
            error: 'Use Super Admin sign-in. It uses phone approval or a first-time email and authenticator setup.',
        });
    }

    if (user.role !== 'super_admin') {
        await sendAdminLoginCode(pool, user);
    }

    return res.status(202).json({
        message: 'If this email belongs to an active admin, a sign-in code has been sent.',
    });
}));

router.post('/auth/verify-invitation-code', otpVerifyLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const invalidCode = () => res.status(401).json({ error: 'Invalid or expired invitation code.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || email.length > 254
        || !/^\d{6}$/.test(code)) {
        return invalidCode();
    }

    const pool = getPool();
    const result = await pool.query(
        `SELECT id, email, role, invited_by, code_hash
         FROM admin_user_invitations
         WHERE email = $1 AND consumed_at IS NULL
           AND expires_at > NOW() AND attempts < $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [email, maxCodeAttempts],
    );
    const challenge = result.rows[0];
    if (!challenge || typeof challenge.code_hash !== 'string') {
        return invalidCode();
    }

    const candidateHash = Buffer.from(hashInvitationCode(email, code), 'hex');
    const storedHash = Buffer.from(challenge.code_hash, 'hex');
    const codeMatches = candidateHash.length === storedHash.length
        && crypto.timingSafeEqual(candidateHash, storedHash);
    if (!codeMatches) {
        await pool.query(
            `UPDATE admin_user_invitations
             SET attempts = attempts + 1,
                 consumed_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE consumed_at END
             WHERE id = $1 AND consumed_at IS NULL
               AND expires_at > NOW() AND attempts < $2`,
            [challenge.id, maxCodeAttempts],
        );
        await pool.query(
            `INSERT INTO security_logs (actor_id, event, details)
             VALUES ($1, 'auth.invitation_code_failed', $2::jsonb)`,
            [challenge.invited_by, JSON.stringify({ invitationId: challenge.id })],
        );
        return invalidCode();
    }

    const authenticatedUser = await withTransaction(pool, async (client) => {
        const lockedInvitation = await client.query(
            `SELECT id, email, role, invited_by
             FROM admin_user_invitations
             WHERE id = $1 AND email = $2 AND code_hash = $3
               AND consumed_at IS NULL AND expires_at > NOW()
               AND attempts < $4
             FOR UPDATE`,
            [challenge.id, email, hashInvitationCode(email, code), maxCodeAttempts],
        );
        const invitation = lockedInvitation.rows[0];
        if (!invitation) return null;

        const created = await client.query(
            `INSERT INTO admin_users (email, role, email_verified_at, email_verification_required)
             VALUES ($1, $2, NOW(), FALSE)
             ON CONFLICT (email) DO NOTHING
             RETURNING id, email, role, active, auth_version, email_verified_at,
                       email_verification_required`,
            [invitation.email, invitation.role],
        );
        await client.query(
            `UPDATE admin_user_invitations
             SET consumed_at = NOW()
             WHERE id = $1 AND consumed_at IS NULL`,
            [invitation.id],
        );
        const newUser = created.rows[0];
        if (!newUser) return null;

        await ensureAdminPageClient(client, newUser);
        await writeAuditLog(client, invitation.invited_by, 'user.created', {
            userId: newUser.id,
            email: newUser.email,
            role: newUser.role,
        });
        await writeAuditLog(client, newUser.id, 'auth.invitation_code_succeeded');
        return newUser;
    });

    if (!authenticatedUser) {
        return invalidCode();
    }

    setAuthCookie(
        res,
        authenticatedUser.id,
        authenticatedUser.auth_version,
        authenticatedUser.role === 'super_admin' ? { mfaSetupOnly: true } : {},
    );
    return res.json({
        user: {
            id: authenticatedUser.id,
            email: authenticatedUser.email,
            role: authenticatedUser.role,
        },
    });
}));

router.post('/auth/verify-email-link', accountSecurityLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
    if (!token || token.length > 128) {
        return res.status(400).json({ error: 'This verification link is invalid or incomplete.' });
    }

    const pool = getPool();
    const authenticatedUser = await withTransaction(pool, async (client) => {
        const invitation = await client.query(
            `SELECT id, email, role, invited_by
             FROM admin_user_invitations
             WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > NOW()
             FOR UPDATE`,
            [hashEmailVerificationToken(token)],
        );
        if (invitation.rows[0]) {
            const pending = invitation.rows[0];
            const created = await client.query(
                `INSERT INTO admin_users (email, role, email_verified_at, email_verification_required)
                 VALUES ($1, $2, NOW(), FALSE)
                 ON CONFLICT (email) DO NOTHING
                 RETURNING id, email, role, active, auth_version, email_verified_at,
                           email_verification_required`,
                [pending.email, pending.role],
            );
            await client.query(
                `UPDATE admin_user_invitations
                 SET consumed_at = NOW()
                 WHERE id = $1 AND consumed_at IS NULL`,
                [pending.id],
            );
            const newUser = created.rows[0];
            if (!newUser) return null;

            await ensureAdminPageClient(client, newUser);
            await writeAuditLog(client, pending.invited_by, 'user.created', {
                userId: newUser.id,
                email: newUser.email,
                role: newUser.role,
            });
            await writeAuditLog(client, newUser.id, 'auth.email_verification_link_succeeded');
            return newUser;
        }

        const challenge = await client.query(
            `SELECT link.id, link.user_id
             FROM admin_email_verification_tokens AS link
             JOIN admin_users AS users ON users.id = link.user_id
             WHERE link.token_hash = $1
               AND link.consumed_at IS NULL
               AND link.expires_at > NOW()
               AND users.active = TRUE
             FOR UPDATE OF link`,
            [hashEmailVerificationToken(token)],
        );
        if (!challenge.rows[0]) return null;

        await client.query(
            `UPDATE admin_email_verification_tokens
             SET consumed_at = NOW()
             WHERE id = $1 AND consumed_at IS NULL`,
            [challenge.rows[0].id],
        );
        const verified = await client.query(
            `UPDATE admin_users
             SET email_verified_at = COALESCE(email_verified_at, NOW()),
                 email_verification_required = FALSE
             WHERE id = $1 AND active = TRUE
             RETURNING id, email, role, active, auth_version, email_verified_at,
                       email_verification_required`,
            [challenge.rows[0].user_id],
        );
        const verifiedUser = verified.rows[0];
        if (!verifiedUser) return null;

        await ensureAdminPageClient(client, verifiedUser);
        await writeAuditLog(client, verifiedUser.id, 'auth.email_verification_link_succeeded');
        return verifiedUser;
    });

    if (!authenticatedUser) {
        return res.status(400).json({ error: 'This verification link is invalid or expired.' });
    }

    setAuthCookie(
        res,
        authenticatedUser.id,
        authenticatedUser.auth_version,
        authenticatedUser.role === 'super_admin' ? { mfaSetupOnly: true } : {},
    );
    return res.json({
        user: {
            id: authenticatedUser.id,
            email: authenticatedUser.email,
            role: authenticatedUser.role,
        },
    });
}));

router.post('/auth/verify-code', otpVerifyLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const invalidCode = () => res.status(401).json({ error: 'Invalid or expired sign-in code.' });

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return invalidCode();
    }

    const pool = getPool();
    const result = await pool.query(
        `SELECT otp.id, otp.code_hash, users.id AS user_id, users.role,
                users.totp_enabled_at
         FROM admin_login_otps AS otp
         JOIN admin_users AS users ON users.id = otp.user_id
         WHERE users.email = $1 AND users.active = TRUE
           AND otp.consumed_at IS NULL AND otp.expires_at > NOW()
           AND otp.attempts < $2
         ORDER BY otp.created_at DESC
         LIMIT 1`,
        [email, maxCodeAttempts],
    );
    const challenge = result.rows[0];
    if (!challenge) {
        return invalidCode();
    }

    let codeMatches = false;
    if (/^\d{6}$/.test(code)) {
        const candidateHash = Buffer.from(hashLoginCode(challenge.user_id, code), 'hex');
        const storedHash = Buffer.from(challenge.code_hash, 'hex');
        codeMatches = candidateHash.length === storedHash.length
            && crypto.timingSafeEqual(candidateHash, storedHash);
    }

    if (!codeMatches) {
        await pool.query(
            `UPDATE admin_login_otps
             SET attempts = attempts + 1,
                 consumed_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE consumed_at END
             WHERE id = $1 AND consumed_at IS NULL
               AND expires_at > NOW() AND attempts < $2`,
            [challenge.id, maxCodeAttempts],
        );
        await pool.query(
            `INSERT INTO security_logs (actor_id, event, details)
             VALUES ($1, 'auth.otp_failed', '{}'::jsonb)`,
            [challenge.user_id],
        );
        return invalidCode();
    }
    if (challenge.role === 'super_admin') {
        return res.status(403).json({ error: 'Use the protected Super Admin sign-in flow.' });
    }

    const authenticatedUser = await withTransaction(pool, async (client) => {
        const lockedUser = await client.query(
            'SELECT id FROM admin_users WHERE id = $1 AND active = TRUE FOR UPDATE',
            [challenge.user_id],
        );
        if (!lockedUser.rows[0]) return null;

        const consumed = await client.query(
            `UPDATE admin_login_otps AS otp SET consumed_at = NOW()
             FROM admin_users AS users
             WHERE otp.id = $1 AND otp.user_id = users.id
               AND users.active = TRUE AND otp.code_hash = $2
               AND otp.consumed_at IS NULL AND otp.expires_at > NOW()
               AND otp.attempts < $3
             RETURNING users.id, users.email, users.role, users.active,
                       users.auth_version, users.email_verified_at`,
            [challenge.id, hashLoginCode(challenge.user_id, code), maxCodeAttempts],
        );
        const user = consumed.rows[0];
        if (!user) return null;

        const verified = await client.query(
            `UPDATE admin_users
             SET email_verified_at = COALESCE(email_verified_at, NOW()),
                 email_verification_required = FALSE
             WHERE id = $1
             RETURNING id, email, role, active, auth_version, email_verified_at,
                       email_verification_required`,
            [user.id],
        );
        const verifiedUser = verified.rows[0];
        await ensureAdminPageClient(client, verifiedUser);
        await writeAuditLog(client, verifiedUser.id, 'auth.login_succeeded');
        return verifiedUser;
    });
    if (!authenticatedUser) {
        return invalidCode();
    }
    setAuthCookie(
        res,
        authenticatedUser.id,
        authenticatedUser.auth_version,
        authenticatedUser.role === 'super_admin' ? { mfaSetupOnly: true } : {},
    );
    return res.json({
        user: {
            id: authenticatedUser.id,
            email: authenticatedUser.email,
            role: authenticatedUser.role,
        },
    });
}));

router.post('/auth/logout', asyncHandler(async (req, res) => {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (token) {
        let payload;
        try {
            payload = verifyToken(token);
        } catch (error) {
            if (!['JsonWebTokenError', 'NotBeforeError', 'TokenExpiredError'].includes(error.name)) {
                throw error;
            }
        }
        if (payload) {
            const authVersion = Number.isSafeInteger(payload.ver) ? payload.ver : 0;
            await getPool().query(
                `UPDATE admin_users
                 SET auth_version = auth_version + 1, updated_at = NOW()
                 WHERE id = $1 AND active = TRUE AND auth_version = $2`,
                [payload.sub, authVersion],
            );
        }
    }
    clearAuthCookie(res);
    return res.status(204).end();
}));

router.get('/auth/me', (req, res, next) => {
    if (!req.cookies || (!req.cookies[COOKIE_NAME] && !req.cookies[PAGE_CLIENT_COOKIE_NAME])) {
        return res.json({ user: null });
    }
    return authenticate(req, res, next);
}, (req, res) => {
    res.json({ user: req.adminUser });
});

router.post('/auth/totp/recovery-codes', authenticate, accountSecurityLimiter, asyncHandler(async (req, res) => {
    if (req.adminUser.role !== 'super_admin'
        || req.adminUser.mfaSetupRequired
        || !req.adminUser.totpEnabled) {
        return res.status(403).json({ error: 'A verified Super Admin session is required.' });
    }

    const recoveryCodes = generateTotpRecoveryCodes();
    const result = await withTransaction(getPool(), async (client) => {
        const account = await client.query(
            `SELECT id, role, auth_version, totp_enabled_at
             FROM admin_users
             WHERE id = $1 AND active = TRUE
             FOR UPDATE`,
            [req.adminUser.id],
        );
        const current = account.rows[0];
        if (!current
            || current.role !== 'super_admin'
            || current.auth_version !== req.adminUser.authVersion
            || !current.totp_enabled_at) {
            return false;
        }

        await client.query('DELETE FROM admin_totp_recovery_codes WHERE user_id = $1', [current.id]);
        for (const recoveryCode of recoveryCodes) {
            await client.query(
                `INSERT INTO admin_totp_recovery_codes (user_id, code_hash)
                 VALUES ($1, $2)`,
                [current.id, hashTotpRecoveryCode(current.id, recoveryCode)],
            );
        }
        await writeAuditLog(client, current.id, 'auth.super_admin_recovery_codes_rotated');
        return true;
    });

    if (!result) {
        return res.status(409).json({ error: 'Recovery codes are not available for this account.' });
    }
    return res.json({ recoveryCodes });
}));

router.post('/auth/totp/setup', authenticate, accountSecurityLimiter, asyncHandler(async (req, res) => {
    if (req.adminUser.role !== 'super_admin'
        || !req.adminUser.mfaSetupRequired) {
        return res.status(409).json({ error: 'Authenticator setup is not available for this account.' });
    }

    const secret = generateTotpSecret();
    const updated = await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `UPDATE admin_users
             SET totp_secret_encrypted = $1, updated_at = NOW()
             WHERE id = $2 AND active = TRUE AND role = 'super_admin'
               AND totp_enabled_at IS NULL
             RETURNING id`,
            [encryptTotpSecret(secret), req.adminUser.id],
        );
        if (result.rows[0]) {
            await writeAuditLog(client, req.adminUser.id, 'auth.totp_setup_started');
        }
        return result;
    });
    if (!updated.rowCount) {
        return res.status(409).json({ error: 'Authenticator setup is not available for this account.' });
    }
    return res.json({ secret });
}));

router.post('/auth/totp/verify-setup', authenticate, accountSecurityLimiter, asyncHandler(async (req, res) => {
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (req.adminUser.role !== 'super_admin' || !req.adminUser.mfaSetupRequired) {
        return res.status(409).json({ error: 'Authenticator setup is not available for this account.' });
    }

    const recoveryCodes = generateTotpRecoveryCodes();
    const authenticatedUser = await withTransaction(getPool(), async (client) => {
        const account = await client.query(
            `SELECT id, email, role, auth_version, totp_secret_encrypted, totp_enabled_at
             FROM admin_users
             WHERE id = $1 AND active = TRUE
             FOR UPDATE`,
            [req.adminUser.id],
        );
        const current = account.rows[0];
        if (!current || current.role !== 'super_admin') return { error: 'Account is inactive or no longer exists.' };
        if (current.totp_enabled_at) return { error: 'Authenticator setup is already complete.' };
        if (!current.totp_secret_encrypted) return { error: 'Start authenticator setup before verifying a code.' };

        let secret;
        try {
            secret = decryptTotpSecret(current.totp_secret_encrypted);
        } catch {
            const error = new Error(
                'The authenticator secret cannot be decrypted. Configure the matching ADMIN_TOTP_ENCRYPTION_KEY.',
            );
            error.status = 503;
            throw error;
        }
        const step = verifyTotpCode(secret, code);
        if (step === null) {
            await writeAuditLog(client, current.id, 'auth.totp_setup_failed');
            return { error: 'The authenticator code is invalid or expired.' };
        }

        const updated = await client.query(
            `UPDATE admin_users
             SET totp_enabled_at = NOW(),
                 totp_last_used_step = $1,
                 auth_version = auth_version + 1,
                 updated_at = NOW()
             WHERE id = $2
             RETURNING id, email, role, auth_version`,
            [step, current.id],
        );
        for (const recoveryCode of recoveryCodes) {
            await client.query(
                `INSERT INTO admin_totp_recovery_codes (user_id, code_hash)
                 VALUES ($1, $2)`,
                [current.id, hashTotpRecoveryCode(current.id, recoveryCode)],
            );
        }
        await writeAuditLog(client, current.id, 'auth.totp_enabled');
        return { user: updated.rows[0] };
    });

    if (authenticatedUser.error) {
        return res.status(authenticatedUser.error.startsWith('The authenticator') ? 401 : 409)
            .json({ error: authenticatedUser.error });
    }

    setAuthCookie(res, authenticatedUser.user.id, authenticatedUser.user.auth_version, { mfa: true });
    return res.json({ recoveryCodes });
}));

router.post('/auth/super-admin/push/recovery', totpLoginLimiter, asyncHandler(async (req, res) => {
    const recoveryCode = typeof req.body.recoveryCode === 'string'
        ? req.body.recoveryCode.trim()
        : '';
    const invalidCode = () => res.status(401).json({ error: 'Invalid or already used recovery code.' });
    if (!/^[a-f0-9]{24}$/i.test(recoveryCode)) return invalidCode();

    const protectedEmail = getProtectedSuperAdminEmail();
    const pool = getPool();
    const accountResult = await pool.query(
        `SELECT id
         FROM admin_users
         WHERE email = $1 AND role = 'super_admin' AND active = TRUE AND totp_enabled_at IS NOT NULL`,
        [protectedEmail],
    );
    if (!accountResult.rows[0]) return invalidCode();

    const authenticated = await withTransaction(pool, async (client) => {
        const account = await client.query(
            `SELECT id, role, auth_version
             FROM admin_users
             WHERE id = $1 AND active = TRUE AND role = 'super_admin'
             FOR UPDATE`,
            [accountResult.rows[0].id],
        );
        if (!account.rows[0]) return null;
        const pushDevices = await client.query(
            'SELECT EXISTS (SELECT 1 FROM admin_push_subscriptions WHERE user_id = $1) AS registered',
            [account.rows[0].id],
        );
        if (pushDevices.rows[0]?.registered !== true) return null;

        const consumed = await client.query(
            `UPDATE admin_totp_recovery_codes
             SET consumed_at = NOW()
             WHERE user_id = $1 AND code_hash = $2 AND consumed_at IS NULL
             RETURNING id`,
            [account.rows[0].id, hashTotpRecoveryCode(account.rows[0].id, recoveryCode)],
        );
        if (!consumed.rows[0]) return null;
        await writeAuditLog(client, account.rows[0].id, 'auth.super_admin_push_recovery_succeeded');
        return account.rows[0];
    });

    if (!authenticated) return invalidCode();
    setAuthCookie(res, authenticated.id, authenticated.auth_version, { mfa: true });
    return res.json({ authenticated: true });
}));

router.post('/auth/super-admin/verify-totp', totpLoginLimiter, authenticate, asyncHandler(async (req, res) => {
    const totpCode = typeof req.body.totpCode === 'string' ? req.body.totpCode.trim() : '';
    const recoveryCode = typeof req.body.recoveryCode === 'string' ? req.body.recoveryCode.trim() : '';
    const invalidCode = () => res.status(401).json({ error: 'Invalid or expired authenticator code.' });
    if (req.adminUser.role !== 'super_admin'
        || !req.adminUser.mfaEmailVerified
        || !req.adminUser.totpEnabled
        || Boolean(totpCode) === Boolean(recoveryCode)) {
        return invalidCode();
    }

    const authenticated = await withTransaction(getPool(), async (client) => {
        const account = await client.query(
            `SELECT id, role, auth_version, totp_secret_encrypted, totp_enabled_at,
                    totp_last_used_step
             FROM admin_users
             WHERE id = $1 AND active = TRUE
             FOR UPDATE`,
            [req.adminUser.id],
        );
        const current = account.rows[0];
        if (!current
            || current.role !== 'super_admin'
            || current.auth_version !== req.adminUser.authVersion
            || !current.totp_enabled_at) {
            return false;
        }

        const pushDevices = await client.query(
            'SELECT EXISTS (SELECT 1 FROM admin_push_subscriptions WHERE user_id = $1) AS registered',
            [current.id],
        );
        if (pushDevices.rows[0]?.registered === true) return { pushRequired: true };

        if (totpCode) {
            let totpSecret;
            try {
                totpSecret = decryptTotpSecret(current.totp_secret_encrypted);
            } catch {
                const error = new Error(
                    'The authenticator secret cannot be decrypted. Configure the matching local ADMIN_TOTP_ENCRYPTION_KEY or re-enroll authenticator setup.',
                );
                error.status = 503;
                throw error;
            }
            const step = verifyTotpCode(
                totpSecret,
                totpCode,
                Date.now(),
                Number(current.totp_last_used_step),
            );
            if (step === null) return false;
            await client.query(
                `UPDATE admin_users
                 SET totp_last_used_step = $1
                 WHERE id = $2`,
                [step, current.id],
            );
        } else {
            const consumed = await client.query(
                `UPDATE admin_totp_recovery_codes
                 SET consumed_at = NOW()
                 WHERE user_id = $1 AND code_hash = $2 AND consumed_at IS NULL
                 RETURNING id`,
                [current.id, hashTotpRecoveryCode(current.id, recoveryCode)],
            );
            if (!consumed.rows[0]) return false;
        }

        await writeAuditLog(client, current.id, 'auth.super_admin_login_succeeded', {
            recoveryCodeUsed: Boolean(recoveryCode),
        });
        return { authenticated: true };
    });

    if (authenticated?.pushRequired) {
        return res.status(403).json({ error: 'Approve sign-in from a registered Android phone.' });
    }
    if (!authenticated?.authenticated) {
        await getPool().query(
            `INSERT INTO security_logs (actor_id, event, details)
             VALUES ($1, 'auth.super_admin_mfa_failed', '{}'::jsonb)`,
            [req.adminUser.id],
        );
        return invalidCode();
    }

    setAuthCookie(res, req.adminUser.id, req.adminUser.authVersion, { mfa: true });
    return res.json({ authenticated: true });
}));

router.post('/profile/password', authenticate, accountSecurityLimiter, asyncHandler(async (req, res) => {
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (newPassword.length < 12
        || newPassword.length > 128
        || Buffer.byteLength(newPassword, 'utf8') > 512) {
        return res.status(400).json({ error: 'Password must be 12 to 128 characters long.' });
    }
    if (newPassword !== confirmPassword) {
        return res.status(400).json({ error: 'New password and confirmation do not match.' });
    }

    const updated = await withTransaction(getPool(), async (client) => {
        const account = await client.query(
            'SELECT id, email, role, password_hash FROM admin_users WHERE id = $1 AND active = TRUE FOR UPDATE',
            [req.adminUser.id],
        );
        const current = account.rows[0];
        if (!current) {
            return { status: 401, error: 'Account is inactive or no longer exists.' };
        }
        if (current.password_hash && !await verifyPassword(currentPassword, current.password_hash)) {
            return { status: 401, error: 'Current password is incorrect.' };
        }
        if (current.password_hash && await verifyPassword(newPassword, current.password_hash)) {
            return { status: 400, error: 'Choose a password different from your current password.' };
        }

        const passwordHash = await hashPassword(newPassword);
        const result = await client.query(
            `UPDATE admin_users
             SET password_hash = $1, auth_version = auth_version + 1, updated_at = NOW()
             WHERE id = $2
             RETURNING id, email, role, auth_version`,
            [passwordHash, current.id],
        );
        await client.query(
            `UPDATE admin_login_links SET consumed_at = NOW()
             WHERE user_id = $1 AND consumed_at IS NULL`,
            [current.id],
        );
        await writeAuditLog(client, current.id, 'auth.password_changed');
        const { id, email, role, auth_version: authVersion } = result.rows[0];
        return { user: { id, email, role }, authVersion };
    });

    if (updated.error) {
        return res.status(updated.status).json({ error: updated.error });
    }
    const claims = req.adminUser.role === 'super_admin'
        ? (req.adminUser.totpEnabled ? { mfa: true } : { mfaSetupOnly: true })
        : {};
    setAuthCookie(res, updated.user.id, updated.authVersion, claims);
    return res.json({ user: updated.user });
}));

router.post('/profile/email/request-code', authenticate, accountSecurityLimiter, asyncHandler(async (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const pool = getPool();
    const code = generateLoginCode();
    const challenge = await withTransaction(pool, async (client) => {
        const account = await client.query(
            'SELECT id, email, password_hash FROM admin_users WHERE id = $1 AND active = TRUE FOR UPDATE',
            [req.adminUser.id],
        );
        const current = account.rows[0];
        if (!current) {
            return { status: 401, error: 'Account is inactive or no longer exists.' };
        }
        if (current.email.toLowerCase() === getProtectedSuperAdminEmail()) {
            return { status: 403, error: 'The protected Super Admin email cannot be changed.' };
        }
        if (email === current.email) {
            return { status: 400, error: 'That is already the email address on your account.' };
        }
        if (current.password_hash && !await verifyPassword(currentPassword, current.password_hash)) {
            return { status: 401, error: 'Current password is incorrect.' };
        }

        const existing = await client.query(
            'SELECT id FROM admin_users WHERE email = $1',
            [email],
        );
        if (existing.rows[0]) {
            return { status: 409, error: 'That email address is already assigned to an admin account.' };
        }

        const recentChallenges = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM admin_email_change_otps
             WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '15 minutes'`,
            [current.id],
        );
        if (recentChallenges.rows[0].count >= 3) {
            return { status: 429, error: 'Too many email confirmation codes. Try again in 15 minutes.' };
        }

        await client.query(
            `UPDATE admin_email_change_otps SET consumed_at = NOW()
             WHERE user_id = $1 AND consumed_at IS NULL`,
            [current.id],
        );
        const created = await client.query(
            `INSERT INTO admin_email_change_otps (user_id, target_email, code_hash, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes')
             RETURNING id`,
            [current.id, email, hashEmailChangeCode(current.id, email, code)],
        );
        await writeAuditLog(client, current.id, 'user.email_change_requested');
        return { id: created.rows[0].id, userId: current.id };
    });

    if (challenge.error) {
        return res.status(challenge.status).json({ error: challenge.error });
    }

    try {
        await sendEmailChangeCode(getMailConfig(), email, code);
    } catch (error) {
        await pool.query(
            'UPDATE admin_email_change_otps SET consumed_at = NOW() WHERE id = $1 AND consumed_at IS NULL',
            [challenge.id],
        );
        console.error('Admin email change confirmation delivery failed:', error);
        const deliveryError = new Error('Could not send the email confirmation code. Check the email provider settings and try again.');
        deliveryError.status = 503;
        throw deliveryError;
    }

    return res.status(202).json({
        message: 'A confirmation code has been sent to the new email address.',
    });
}));

router.post('/profile/email/verify-code', authenticate, accountSecurityLimiter, asyncHandler(async (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const invalidCode = () => res.status(401).json({ error: 'Invalid or expired email confirmation code.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^\d{6}$/.test(code)) {
        return invalidCode();
    }

    let updated;
    try {
        updated = await withTransaction(getPool(), async (client) => {
            const account = await client.query(
                'SELECT id, email, role FROM admin_users WHERE id = $1 AND active = TRUE FOR UPDATE',
                [req.adminUser.id],
            );
            const current = account.rows[0];
            if (!current) {
                return { status: 401, error: 'Account is inactive or no longer exists.' };
            }
            if (current.email.toLowerCase() === getProtectedSuperAdminEmail()) {
                return { status: 403, error: 'The protected Super Admin email cannot be changed.' };
            }

            const result = await client.query(
                `SELECT id, code_hash
                 FROM admin_email_change_otps
                 WHERE user_id = $1 AND target_email = $2
                   AND consumed_at IS NULL AND expires_at > NOW() AND attempts < $3
                 ORDER BY created_at DESC
                 LIMIT 1
                 FOR UPDATE`,
                [current.id, email, maxCodeAttempts],
            );
            const challenge = result.rows[0];
            if (!challenge) {
                return { status: 401, error: 'Invalid or expired email confirmation code.' };
            }

            const candidateHash = Buffer.from(hashEmailChangeCode(current.id, email, code), 'hex');
            const storedHash = Buffer.from(challenge.code_hash, 'hex');
            const codeMatches = candidateHash.length === storedHash.length
                && crypto.timingSafeEqual(candidateHash, storedHash);
            if (!codeMatches) {
                await client.query(
                    `UPDATE admin_email_change_otps
                     SET attempts = attempts + 1,
                         consumed_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE consumed_at END
                     WHERE id = $1 AND consumed_at IS NULL
                       AND expires_at > NOW() AND attempts < $2`,
                    [challenge.id, maxCodeAttempts],
                );
                await writeAuditLog(client, current.id, 'auth.email_change_code_failed');
                return { status: 401, error: 'Invalid or expired email confirmation code.' };
            }

            const duplicate = await client.query(
                'SELECT id FROM admin_users WHERE email = $1 AND id <> $2',
                [email, current.id],
            );
            if (duplicate.rows[0]) {
                await client.query(
                    'UPDATE admin_email_change_otps SET consumed_at = NOW() WHERE id = $1',
                    [challenge.id],
                );
                return { status: 409, error: 'That email address is already assigned to an admin account.' };
            }

            const saved = await client.query(
                `UPDATE admin_users
                 SET email = $1, email_verified_at = NOW(),
                     email_verification_required = FALSE,
                     auth_version = auth_version + 1, updated_at = NOW()
                 WHERE id = $2
                 RETURNING id, email, role, auth_version`,
                [email, current.id],
            );
            await client.query(
                `UPDATE page_clients
                 SET email = $1, auth_version = auth_version + 1, updated_at = NOW()
                 WHERE admin_user_id = $2`,
                [email, current.id],
            );
            await client.query(
                `UPDATE admin_email_change_otps SET consumed_at = NOW()
                 WHERE user_id = $1 AND consumed_at IS NULL`,
                [current.id],
            );
            await client.query(
                `UPDATE admin_login_otps SET consumed_at = NOW()
                 WHERE user_id = $1 AND consumed_at IS NULL`,
                [current.id],
            );
            await client.query(
                `UPDATE admin_login_links SET consumed_at = NOW()
                 WHERE user_id = $1 AND consumed_at IS NULL`,
                [current.id],
            );
            await client.query(
                `UPDATE page_client_login_otps
                 SET consumed_at = NOW()
                 WHERE client_id IN (
                     SELECT id FROM page_clients WHERE admin_user_id = $1
                 ) AND consumed_at IS NULL`,
                [current.id],
            );
            await client.query(
                `UPDATE page_client_login_links
                 SET consumed_at = NOW()
                 WHERE client_id IN (
                     SELECT id FROM page_clients WHERE admin_user_id = $1
                 ) AND consumed_at IS NULL`,
                [current.id],
            );
            await writeAuditLog(client, current.id, 'user.email_changed');
            const { id, email: updatedEmail, role, auth_version: authVersion } = saved.rows[0];
            return { user: { id, email: updatedEmail, role }, authVersion };
        });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'That email address is already assigned to an admin account.' });
        }
        throw error;
    }

    if (updated.error) {
        return res.status(updated.status).json({ error: updated.error });
    }
    const claims = req.adminUser.role === 'super_admin'
        ? (req.adminUser.totpEnabled ? { mfa: true } : { mfaSetupOnly: true })
        : {};
    setAuthCookie(res, updated.user.id, updated.authVersion, claims);
    return res.json({ user: updated.user });
}));

router.post('/backups/download', requireSameOrigin, authenticate, requirePermissions('backups.manage'), asyncHandler(async (req, res) => {
    if (backupInProgress) {
        const error = new Error('A database backup is already in progress. Try again shortly.');
        error.status = 409;
        throw error;
    }

    backupInProgress = true;
    let cleanup = async () => {};
    try {
        const encryption = await createBackupCipher(req.body?.passphrase);
        await withTransaction(getPool(), async (client) => {
            await writeAuditLog(client, req.adminUser.id, 'database.backup_download_requested', {
                format: 'aes-256-gcm',
            });
        });

        const backup = await startPgDump();
        cleanup = backup.cleanup;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        res.set({
            'Cache-Control': 'no-store, private',
            'Content-Disposition': `attachment; filename="hanvika-database-backup-${timestamp}.sql.enc"`,
            'Content-Type': 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
        });
        await streamPgDump(backup.child, res, encryption);
    } finally {
        backupInProgress = false;
        await cleanup();
    }
}));

router.get('/dashboard', authenticate, requirePermissions('dashboard.view'), asyncHandler(async (req, res) => {
    const pool = getPool();
    const daysValue = Number.parseInt(req.query.days, 10);
    const days = [7, 30, 90].includes(daysValue) ? daysValue : 30;
    const [summary, timeseries, popularPages] = await Promise.all([
        pool.query(
            `SELECT
                COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS views_30_days,
                COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day')::int AS views_24_hours,
                COUNT(DISTINCT path)::int AS tracked_pages
             FROM page_views`,
        ),
        pool.query(
            `SELECT to_char(days.day, 'YYYY-MM-DD') AS date, COALESCE(views.count, 0)::int AS views
             FROM generate_series(CURRENT_DATE - ($1::int - 1), CURRENT_DATE, INTERVAL '1 day') AS days(day)
             LEFT JOIN (
                SELECT created_at::date AS day, COUNT(*) AS count
                FROM page_views
                WHERE created_at >= CURRENT_DATE - ($1::int - 1)
                GROUP BY created_at::date
             ) AS views ON views.day = days.day
             ORDER BY days.day`,
            [days],
        ),
        pool.query(
            `SELECT path, COUNT(*)::int AS views
             FROM page_views
             WHERE created_at >= NOW() - INTERVAL '30 days'
             GROUP BY path
             ORDER BY views DESC
             LIMIT 8`,
        ),
    ]);

    res.json({
        summary: summary.rows[0],
        timeseries: timeseries.rows,
        popularPages: popularPages.rows,
        rangeDays: days,
    });
}));

router.get('/content', authenticate, requirePermissions('content.view'), asyncHandler(async (req, res) => {
    const result = await getPool().query(
        'SELECT payload, updated_at FROM site_content WHERE id = $1',
        ['main'],
    );
    res.json({
        content: result.rows[0]
            ? {
                ...siteData,
                ...result.rows[0].payload,
                theme: sanitizeTheme(result.rows[0].payload.theme || siteData.theme),
                freelancing: result.rows[0].payload.freelancing || siteData.freelancing,
                homeSectionVisibility: sanitizeHomeSectionVisibility(
                    result.rows[0].payload.homeSectionVisibility,
                ),
                toolsPage: sanitizeToolsPage(result.rows[0].payload.toolsPage),
            }
            : siteData,
        updatedAt: result.rows[0] ? result.rows[0].updated_at : null,
    });
}));

router.get('/resources', authenticate, requirePermissions('resources.view'), asyncHandler(async (req, res) => {
    const resources = await discoverResources(getPool());
    res.json({ resources });
}));

router.get('/resources/:resourceId', authenticate, requirePermissions('resources.view'), asyncHandler(async (req, res) => {
    const pool = getPool();
    const resource = await getResource(pool, req.params.resourceId);
    const rows = await readResourceRows(pool, resource);
    res.json({ resource, rows });
}));

router.put('/resources/:resourceId/:rowId', authenticate, requirePermissions('resources.edit'), asyncHandler(async (req, res) => {
    const pool = getPool();
    const resource = await getResource(pool, req.params.resourceId);
    const statement = buildUpdateStatement(resource, req.params.rowId, req.body && req.body.updates);
    const updatedRow = await withTransaction(pool, async (client) => {
        const result = await client.query(statement.text, statement.values);
        if (!result.rows[0]) {
            const error = new Error('The selected record no longer exists.');
            error.status = 404;
            throw error;
        }
        await writeAuditLog(client, req.adminUser.id, 'database.resource_updated', {
            resource: resource.id,
            columns: statement.updatedColumns,
        });
        return result.rows[0];
    });

    res.json({ row: updatedRow, saved: true });
}));

router.put('/content', authenticate, requirePermissions('content.edit'), asyncHandler(async (req, res) => {
    const content = sanitizeContent(req.body);
    const pool = getPool();

    await withTransaction(pool, async (client) => {
        await client.query(
            `INSERT INTO site_content (id, payload, updated_by, updated_at)
             VALUES ('main', $1::jsonb, $2, NOW())
             ON CONFLICT (id) DO UPDATE
             SET payload = EXCLUDED.payload, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [JSON.stringify(content), req.adminUser.id],
        );
        await writeAuditLog(client, req.adminUser.id, 'content.updated', {
            serviceCount: content.services.length,
        });
    });

    res.json({ content, saved: true });
}));

router.get('/page-clients', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    const protectedEmail = getProtectedSuperAdminEmail();
    const canViewProtectedAccount = canViewProtectedSuperAdminAccount(req.adminUser, protectedEmail);
    const result = await getPool().query(
        `SELECT clients.id, clients.email, clients.active,
                clients.admin_user_id AS "adminUserId",
                admins.role AS "adminRole", admins.active AS "adminActive",
                admins.email_verified_at AS "emailVerifiedAt",
                roles.permissions AS "adminPermissions",
                access.page_id AS "pageId", pages.title AS "pageTitle",
                pages.slug, pages.page_type AS "pageType", pages.status AS "pageStatus",
                access.edit_content AS "editContent",
                access.edit_layout AS "editLayout",
                access.edit_identity AS "editIdentity"
         FROM page_clients clients
         LEFT JOIN admin_users admins ON admins.id = clients.admin_user_id
         LEFT JOIN admin_roles roles ON roles.name = admins.role
         LEFT JOIN page_client_access access ON access.client_id = clients.id
         LEFT JOIN site_pages pages ON pages.id = access.page_id
         WHERE $1::boolean OR (
             admins.role IS DISTINCT FROM 'super_admin'
             AND LOWER(clients.email) <> $2
         )
         ORDER BY clients.created_at ASC, pages.title ASC`,
        [canViewProtectedAccount, protectedEmail],
    );
    const clients = new Map();
    for (const row of result.rows) {
        if (!clients.has(row.id)) {
            clients.set(row.id, {
                id: row.id,
                email: row.email,
                active: row.active,
                adminManaged: Boolean(row.adminUserId),
                roleBasedAccess: Boolean(row.adminUserId && row.adminActive
                    && row.emailVerifiedAt
                    && isClientPortalRole(row.adminRole, row.adminPermissions)),
                adminRole: row.adminRole,
                assignments: [],
            });
        }
        if (row.pageId) {
            clients.get(row.id).assignments.push({
                pageId: row.pageId,
                pageTitle: row.pageTitle,
                slug: row.slug,
                pageType: row.pageType,
                pageStatus: row.pageStatus,
                editContent: row.editContent,
                editLayout: row.editLayout,
                editIdentity: row.editIdentity,
            });
        }
    }
    res.json({ clients: [...clients.values()] });
}));

router.post('/page-clients', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    const input = req.body || {};
    if (Object.keys(input).some((key) => !['email', 'assignments'].includes(key))) {
        return res.status(400).json({ error: 'Page client details contain an unsupported field.' });
    }
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid client email address.' });
    }
    const assignments = normalizePageClientAssignments(input.assignments);
    try {
        const created = await withTransaction(getPool(), async (client) => {
            await validatePageClientAssignments(client, assignments);
            const result = await client.query(
                `INSERT INTO page_clients (email, created_by)
                 VALUES ($1, $2)
                 RETURNING id, email, active`,
                [email, req.adminUser.id],
            );
            await insertPageClientAssignments(client, result.rows[0].id, assignments, req.adminUser.id);
            await writeAuditLog(client, req.adminUser.id, 'page_client.created', {
                clientId: result.rows[0].id,
                pageIds: assignments.map((assignment) => assignment.pageId),
            });
            return result.rows[0];
        });
        res.status(201).json({ client: created });
    } catch (error) {
        if (error.code === '23505') {
            throw pageClientError('A page client with this email already exists.', 409);
        }
        throw error;
    }
}));

router.put('/page-clients/:id/access', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page client ID is invalid.' });
    }
    const input = req.body || {};
    if (Object.keys(input).some((key) => key !== 'assignments')) {
        return res.status(400).json({ error: 'Page client access contains an unsupported field.' });
    }
    const assignments = normalizePageClientAssignments(input.assignments, { allowEmpty: true });
    await withTransaction(getPool(), async (client) => {
        const account = await client.query(
            'SELECT id, admin_user_id FROM page_clients WHERE id = $1 FOR UPDATE',
            [req.params.id],
        );
        if (!account.rows[0]) {
            throw pageClientError('Page client not found.', 404);
        }
        if (account.rows[0].admin_user_id) {
            throw pageClientError('This account is managed by its Admin team role.', 409);
        }
        await validatePageClientAssignments(client, assignments);
        await client.query(
            `UPDATE page_client_edits
             SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW()
             WHERE client_id = $2 AND status = 'pending'`,
            [req.adminUser.id, req.params.id],
        );
        await client.query('DELETE FROM page_client_access WHERE client_id = $1', [req.params.id]);
        await insertPageClientAssignments(client, req.params.id, assignments, req.adminUser.id);
        await writeAuditLog(client, req.adminUser.id, 'page_client.access_updated', {
            clientId: req.params.id,
            pageIds: assignments.map((assignment) => assignment.pageId),
        });
    });
    res.json({ saved: true });
}));

router.patch('/page-clients/:id', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    const input = req.body || {};
    if (!isUuid(req.params.id) || typeof input.active !== 'boolean'
        || Object.keys(input).some((key) => key !== 'active')) {
        return res.status(400).json({ error: 'Provide a valid page client ID and active status.' });
    }
    const updated = await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `UPDATE page_clients
             SET active = $1, auth_version = auth_version + 1, updated_at = NOW()
             WHERE id = $2
             RETURNING id, email, active`,
            [input.active, req.params.id],
        );
        if (!result.rows[0]) {
            throw pageClientError('Page client not found.', 404);
        }
        if (!input.active) {
            await client.query(
                `UPDATE page_client_login_otps SET consumed_at = NOW()
                 WHERE client_id = $1 AND consumed_at IS NULL`,
                [req.params.id],
            );
            await client.query(
                `UPDATE page_client_login_links SET consumed_at = NOW()
                 WHERE client_id = $1 AND consumed_at IS NULL`,
                [req.params.id],
            );
            await client.query(
                `UPDATE page_client_edits
                 SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW()
                 WHERE client_id = $2 AND status = 'pending'`,
                [req.adminUser.id, req.params.id],
            );
        }
        await writeAuditLog(client, req.adminUser.id, 'page_client.status_updated', {
            clientId: req.params.id,
            active: input.active,
        });
        return result.rows[0];
    });
    res.json({ client: updated });
}));

router.delete('/page-clients/:id', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page client ID is invalid.' });
    }
    await withTransaction(getPool(), async (client) => {
        const account = await client.query(
            'SELECT id, admin_user_id FROM page_clients WHERE id = $1 FOR UPDATE',
            [req.params.id],
        );
        if (!account.rows[0]) {
            throw pageClientError('Page client not found.', 404);
        }
        if (account.rows[0].admin_user_id) {
            throw pageClientError('This account is managed by its Admin team role.', 409);
        }
        await client.query('DELETE FROM page_clients WHERE id = $1', [req.params.id]);
        await writeAuditLog(client, req.adminUser.id, 'page_client.deleted', {
            clientId: account.rows[0].id,
        });
    });
    res.status(204).end();
}));

router.get('/page-client-edits', authenticate, requirePermissions('pages.publish'), asyncHandler(async (req, res) => {
    const result = await getPool().query(
        `SELECT edits.id, edits.client_id AS "clientId", clients.email AS "clientEmail",
                edits.page_id AS "pageId", edits.submitted_at AS "submittedAt",
                edits.submitted_page AS "submittedPage",
                pages.slug, pages.subdomain, pages.title, pages.nav_label AS "navLabel",
                pages.blocks, pages.page_type AS "pageType", pages.page_layout AS layout,
                pages.status, pages.updated_at::text AS "baseUpdatedAt"
         FROM page_client_edits edits
         JOIN page_clients clients ON clients.id = edits.client_id
         JOIN site_pages pages ON pages.id = edits.page_id
         WHERE edits.status = 'pending' AND pages.status <> 'archived'
         ORDER BY edits.submitted_at ASC
         LIMIT 100`,
    );
    const edits = result.rows.map((row) => ({
        id: row.id,
        clientId: row.clientId,
        clientEmail: row.clientEmail,
        submittedAt: row.submittedAt,
        current: sanitizePage(row),
        proposed: sanitizePage({ ...row.submittedPage, status: row.status }),
    }));
    res.json({ edits });
}));

router.post('/page-client-edits/:id/review', authenticate, requirePermissions('pages.publish'), asyncHandler(async (req, res) => {
    const input = req.body || {};
    if (!isUuid(req.params.id) || !['approve', 'reject'].includes(input.action)
        || Object.keys(input).some((key) => key !== 'action')) {
        return res.status(400).json({ error: 'Choose approve or reject for a valid page edit.' });
    }
    try {
        const reviewed = await withTransaction(getPool(), async (client) => {
            const editResult = await client.query(
                `SELECT id, client_id AS "clientId", page_id AS "pageId",
                        submitted_page AS "submittedPage", base_updated_at::text AS "baseUpdatedAt"
                 FROM page_client_edits
                 WHERE id = $1 AND status = 'pending'
                 FOR UPDATE`,
                [req.params.id],
            );
            const edit = editResult.rows[0];
            if (!edit) throw pageClientError('Pending page edit not found.', 404);

            const pageResult = await client.query(
                `SELECT slug, subdomain, title, nav_label AS "navLabel", blocks,
                        page_type AS "pageType", page_layout AS layout, status,
                        updated_at::text AS "version"
                 FROM site_pages WHERE id = $1 FOR UPDATE`,
                [edit.pageId],
            );
            const current = pageResult.rows[0];
            if (!current || current.status === 'archived') {
                throw pageClientError('The assigned page is no longer available.', 409);
            }

            if (input.action === 'approve') {
                if (current.version !== edit.baseUpdatedAt) {
                    throw pageClientError('The page changed after this edit was submitted. Ask the client to review and submit their changes again.', 409);
                }
                const proposed = sanitizePage({ ...edit.submittedPage, status: current.status });
                await client.query(
                    `UPDATE site_pages
                     SET slug = $1, subdomain = $2, title = $3, nav_label = $4, blocks = $5::jsonb,
                         page_type = $6, page_layout = $7::jsonb, updated_by = $8, updated_at = NOW()
                     WHERE id = $9`,
                    [
                        proposed.slug,
                        proposed.subdomain,
                        proposed.title,
                        proposed.navLabel,
                        JSON.stringify(proposed.blocks),
                        proposed.pageType,
                        JSON.stringify(proposed.layout),
                        req.adminUser.id,
                        edit.pageId,
                    ],
                );
            }
            await client.query(
                `UPDATE page_client_edits
                 SET status = $1, reviewed_by = $2, reviewed_at = NOW()
                 WHERE id = $3`,
                [input.action === 'approve' ? 'approved' : 'rejected', req.adminUser.id, edit.id],
            );
            const event = input.action === 'approve'
                ? 'page_client.edit_approved'
                : 'page_client.edit_rejected';
            await writeAuditLog(client, req.adminUser.id, event, {
                clientId: edit.clientId,
                editId: edit.id,
                pageId: edit.pageId,
            });
            return { id: edit.id, status: input.action === 'approve' ? 'approved' : 'rejected' };
        });
        res.json({ edit: reviewed });
    } catch (error) {
        if (error.code === '23505') {
            throw pageClientError('The proposed page URL is already in use. Correct the URL before approving.', 409);
        }
        throw error;
    }
}));

router.get('/pages/:id/files', authenticate, requirePermissions('pages.files.manage'), loadActivePageForFiles, asyncHandler(async (req, res) => {
    const result = await getPool().query(
        `SELECT id, slug, original_name AS "originalName",
                content_type AS "contentType", size_bytes::text AS "sizeBytes",
                created_at AS "createdAt"
         FROM page_files
         WHERE page_id = $1
         ORDER BY created_at DESC, id DESC`,
        [req.pageFilePage.id],
    );
    res.json({ files: result.rows });
}));

router.post('/pages/:id/files', authenticate, requirePermissions('pages.files.manage'), loadActivePageForFiles, handlePageFileUpload, asyncHandler(async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Choose a file to upload.' });
    }

    try {
        const pool = getPool();
        const insertedFile = await withTransaction(pool, async (client) => {
            const activePage = await client.query(
                `SELECT id FROM site_pages
                 WHERE id = $1 AND status <> 'archived'
                 FOR UPDATE`,
                [req.pageFilePage.id],
            );
            if (!activePage.rows[0]) return { missing: true };

            const countResult = await client.query(
                'SELECT COUNT(*)::int AS count FROM page_files WHERE page_id = $1',
                [req.pageFilePage.id],
            );
            if (countResult.rows[0].count >= MAX_PAGE_FILES_PER_PAGE) return null;

            const originalName = normalizePageFileName(req.file.originalname);
            const contentType = typeof req.file.mimetype === 'string' && req.file.mimetype.length <= 120
                ? req.file.mimetype
                : 'application/octet-stream';
            const result = await client.query(
                `INSERT INTO page_files
                     (page_id, slug, original_name, storage_key, content_type, size_bytes, uploaded_by)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 RETURNING id, slug, original_name AS "originalName",
                           content_type AS "contentType", size_bytes::text AS "sizeBytes",
                           created_at AS "createdAt"`,
                [
                    req.pageFilePage.id,
                    createPageFileSlug(originalName),
                    originalName,
                    req.file.filename,
                    contentType,
                    req.file.size,
                    req.adminUser.id,
                ],
            );
            return result.rows[0];
        });

        if (insertedFile === null) {
            await removePageFile(req.file.filename);
            return res.status(409).json({ error: 'This page already has the maximum of 100 files.' });
        }
        if (insertedFile.missing) {
            await removePageFile(req.file.filename);
            return res.status(404).json({ error: 'Page not found or is no longer active.' });
        }
        return res.status(201).json({ file: insertedFile });
    } catch (error) {
        try {
            await removePageFile(req.file.filename);
        } catch (cleanupError) {
            console.error('Uploaded page file could not be removed after a database error:', cleanupError);
        }
        throw error;
    }
}));

router.get('/pages/:id/files/package', authenticate, requirePermissions('pages.files.manage'), loadActivePageForFiles, asyncHandler(async (req, res) => {
    const pageId = req.pageFilePage.id;
    if (pageFilePackagesInProgress.has(pageId)) {
        return res.status(409).json({ error: 'A file package for this page is already being downloaded.' });
    }
    pageFilePackagesInProgress.add(pageId);

    try {
        const pool = getPool();
        const result = await pool.query(
            `SELECT id, slug, original_name AS "originalName",
                    storage_key AS "storageKey", size_bytes::text AS "sizeBytes"
             FROM page_files
             WHERE page_id = $1
             ORDER BY original_name ASC, id ASC`,
            [pageId],
        );
        const files = result.rows;
        if (files.length === 0) {
            return res.status(404).json({ error: 'There are no files to package for this page.' });
        }

        const totalBytes = files.reduce((total, file) => total + Number(file.sizeBytes), 0);
        if (!Number.isSafeInteger(totalBytes) || totalBytes > MAX_PAGE_PACKAGE_BYTES) {
            return res.status(413).json({ error: 'Page files exceed the 100 MB package limit.' });
        }

        await streamPageFilePackage(res, req.pageFilePage.slug, files);

        const removedIds = [];
        const cleanupFailures = [];
        for (const file of files) {
            try {
                await removePageFile(file.storageKey);
                removedIds.push(file.id);
            } catch (error) {
                cleanupFailures.push({ id: file.id, error });
                console.error('A page file could not be removed after package download:', {
                    pageId,
                    fileId: file.id,
                    error,
                });
            }
        }

        if (removedIds.length > 0) {
            await withTransaction(pool, async (client) => {
                const deleted = await client.query(
                    `DELETE FROM page_files
                     WHERE page_id = $1 AND id = ANY($2::uuid[])
                     RETURNING id`,
                    [pageId, removedIds],
                );
                if (deleted.rows.length !== removedIds.length) {
                    throw new Error('Page file records could not all be removed after package download.');
                }
                await writeAuditLog(client, req.adminUser.id, 'page.files.package_downloaded', {
                    pageId,
                    fileIds: removedIds,
                });
            });
        }

        if (cleanupFailures.length > 0) {
            const error = new Error('The package was sent, but some server files could not be removed.');
            error.status = 500;
            throw error;
        }
    } finally {
        pageFilePackagesInProgress.delete(pageId);
    }
}));

router.get('/page-files/:slug', authenticate, requirePermissions('pages.files.manage'), asyncHandler(async (req, res) => {
    if (!isPageFileSlug(req.params.slug)) {
        return res.status(400).json({ error: 'File URL slug is invalid.' });
    }
    const result = await getPool().query(
        `SELECT files.slug, files.storage_key AS "storageKey"
         FROM page_files AS files
         JOIN site_pages AS pages ON pages.id = files.page_id
         WHERE files.slug = $1 AND pages.status <> 'archived'`,
        [req.params.slug],
    );
    if (!result.rows[0]) {
        return res.status(404).json({ error: 'Page file not found.' });
    }
    await streamPageFile(res, result.rows[0]);
}));

router.get('/pages', authenticate, requirePermissions('pages.view', 'pages.files.manage'), asyncHandler(async (req, res) => {
    const result = await getPool().query(
        `SELECT id, slug, subdomain, title, nav_label AS "navLabel", page_type AS "pageType", status, created_at, updated_at
         FROM site_pages
         ORDER BY CASE status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, updated_at DESC
         LIMIT 100`,
    );
    res.json({ pages: result.rows, customDomain: getCustomDomain() });
}));

router.get('/pages/:id', authenticate, requirePermissions('pages.edit'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    const result = await getPool().query(
        `SELECT id, slug, subdomain, title, nav_label AS "navLabel", blocks,
                page_type AS "pageType", page_layout AS layout, status, created_at, updated_at
         FROM site_pages WHERE id = $1`,
        [req.params.id],
    );
    if (!result.rows[0]) {
        return res.status(404).json({ error: 'Page not found.' });
    }
    res.json({ page: result.rows[0] });
}));

router.post('/pages', authenticate, requirePermissions('pages.edit'), asyncHandler(async (req, res) => {
    const page = sanitizePage(req.body);
    if (page.status === 'published' && !req.adminUser.permissions.includes('pages.publish')) {
        return res.status(403).json({ error: 'Your role is not permitted to publish pages.' });
    }
    const created = await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `INSERT INTO site_pages (
                 slug, subdomain, title, nav_label, blocks, page_type, page_layout, status,
                 created_by, updated_by, published_at
             )
             VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $9, $9,
                     CASE WHEN $8 = 'published' THEN NOW() ELSE NULL END)
             RETURNING id, slug, subdomain, title, nav_label AS "navLabel", blocks,
                       page_type AS "pageType", page_layout AS layout, status, created_at, updated_at`,
            [
                page.slug,
                page.subdomain,
                page.title,
                page.navLabel,
                JSON.stringify(page.blocks),
                page.pageType,
                JSON.stringify(page.layout),
                page.status,
                req.adminUser.id,
            ],
        );
        await writeAuditLog(client, req.adminUser.id, 'page.created', {
            pageId: result.rows[0].id,
            slug: page.slug,
            status: page.status,
        });
        return result.rows[0];
    });

    res.status(201).json({ page: created });
}));

router.post('/pages/from-reference', authenticate, requirePermissions('pages.edit'), requirePermissions('pages.publish'), pageImportLimiter, asyncHandler(async (req, res) => {
    const { page, sourceHostname } = await createPageFromReference(req.body);
    const customDomain = getCustomDomain();
    const created = await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `INSERT INTO site_pages (
                 slug, subdomain, title, nav_label, blocks, page_type, page_layout, status,
                 created_by, updated_by, published_at
             )
             VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, 'published', $8, $8, NOW())
             RETURNING id, slug, subdomain, title, nav_label AS "navLabel", blocks,
                       page_type AS "pageType", page_layout AS layout, status, created_at, updated_at`,
            [
                page.slug,
                page.subdomain,
                page.title,
                page.navLabel,
                JSON.stringify(page.blocks),
                page.pageType,
                JSON.stringify(page.layout),
                req.adminUser.id,
            ],
        );
        await writeAuditLog(client, req.adminUser.id, 'page.created', {
            pageId: result.rows[0].id,
            slug: page.slug,
            status: 'published',
            sourceHostname,
        });
        return result.rows[0];
    });

    res.status(201).json({ page: created, customDomain });
}));

router.patch('/pages/:id', authenticate, requirePermissions('pages.edit'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    const page = sanitizePage(req.body);
    const updated = await withTransaction(getPool(), async (client) => {
        const current = await client.query(
            'SELECT status FROM site_pages WHERE id = $1 FOR UPDATE',
            [req.params.id],
        );
        if (!current.rows[0] || current.rows[0].status === 'archived') {
            const error = new Error('Page not found or archived.');
            error.status = 404;
            throw error;
        }
        if (page.status !== current.rows[0].status && !req.adminUser.permissions.includes('pages.publish')) {
            const error = new Error('Your role is not permitted to publish or unpublish pages.');
            error.status = 403;
            throw error;
        }
        const result = await client.query(
            `UPDATE site_pages
             SET slug = $1, subdomain = $2, title = $3, nav_label = $4, blocks = $5::jsonb,
                 page_type = $6, page_layout = $7::jsonb, status = $8,
                 updated_by = $9, updated_at = NOW(),
                 published_at = CASE WHEN $8 = 'published' THEN COALESCE(published_at, NOW()) ELSE NULL END
             WHERE id = $10 AND status <> 'archived'
             RETURNING id, slug, subdomain, title, nav_label AS "navLabel", blocks,
                       page_type AS "pageType", page_layout AS layout, status, created_at, updated_at`,
            [
                page.slug,
                page.subdomain,
                page.title,
                page.navLabel,
                JSON.stringify(page.blocks),
                page.pageType,
                JSON.stringify(page.layout),
                page.status,
                req.adminUser.id,
                req.params.id,
            ],
        );
        if (!result.rows[0]) {
            const error = new Error('Page not found or archived.');
            error.status = 404;
            throw error;
        }
        await writeAuditLog(client, req.adminUser.id, 'page.updated', {
            pageId: result.rows[0].id,
            slug: page.slug,
            status: page.status,
        });
        return result.rows[0];
    });
    res.json({ page: updated, saved: true });
}));

router.delete('/pages/:id', authenticate, requirePermissions('pages.publish'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `UPDATE site_pages
             SET status = 'archived', updated_by = $1, updated_at = NOW(), published_at = NULL
             WHERE id = $2 AND status <> 'archived'
             RETURNING id, slug`,
            [req.adminUser.id, req.params.id],
        );
        if (!result.rows[0]) {
            const error = new Error('Page not found or already archived.');
            error.status = 404;
            throw error;
        }
        await client.query(
            `UPDATE page_client_edits
             SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW()
             WHERE page_id = $2 AND status = 'pending'`,
            [req.adminUser.id, req.params.id],
        );
        await writeAuditLog(client, req.adminUser.id, 'page.archived', {
            pageId: result.rows[0].id,
            slug: result.rows[0].slug,
        });
    });
    res.status(204).end();
}));

router.post('/pages/:id/restore', authenticate, requirePermissions('pages.publish'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    const restored = await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `UPDATE site_pages
             SET status = 'draft', updated_by = $1, updated_at = NOW()
             WHERE id = $2 AND status = 'archived'
             RETURNING id, slug, title`,
            [req.adminUser.id, req.params.id],
        );
        if (!result.rows[0]) {
            const error = new Error('Archived page not found.');
            error.status = 404;
            throw error;
        }
        await writeAuditLog(client, req.adminUser.id, 'page.restored', {
            pageId: result.rows[0].id,
            slug: result.rows[0].slug,
        });
        return result.rows[0];
    });
    res.json({ page: restored, status: 'draft' });
}));

router.get('/logs', authenticate, requirePermissions('logs.view'), asyncHandler(async (req, res) => {
    const protectedEmail = getProtectedSuperAdminEmail();
    const canViewProtectedAccount = canViewProtectedSuperAdminAccount(req.adminUser, protectedEmail);
    const result = await getPool().query(
        `SELECT logs.id, logs.event, logs.details, logs.created_at,
                CASE WHEN $1::boolean OR (
                    users.role IS DISTINCT FROM 'super_admin'
                    AND LOWER(users.email) <> $2
                ) THEN users.email ELSE NULL END AS actor_email
         FROM security_logs AS logs
         LEFT JOIN admin_users AS users ON users.id = logs.actor_id
         ORDER BY logs.created_at DESC
         LIMIT 100`,
        [canViewProtectedAccount, protectedEmail],
    );
    const logs = result.rows.map((log) => {
        const details = log.details;
        if (!canViewProtectedAccount && log.event.startsWith('auth.super_admin_push_')) {
            return { ...log, details: {} };
        }
        if (canViewProtectedAccount || !details || typeof details !== 'object'
            || Array.isArray(details)
            || typeof details.email !== 'string'
            || details.email.toLowerCase() !== protectedEmail) {
            return log;
        }
        return { ...log, details: { ...details, email: '[redacted]' } };
    });
    res.json({ logs });
}));

router.get('/users', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    const protectedEmail = getProtectedSuperAdminEmail();
    const canViewProtectedAccount = canViewProtectedSuperAdminAccount(req.adminUser, protectedEmail);
    const result = await getPool().query(
        `SELECT id, email, role, active, email_verified_at AS "emailVerifiedAt",
                email_verification_required AS "emailVerificationRequired", created_at
         FROM admin_users
         WHERE $1::boolean OR (
             role IS DISTINCT FROM 'super_admin'
             AND LOWER(email) <> $2
         )
         ORDER BY created_at ASC`,
        [canViewProtectedAccount, protectedEmail],
    );
    res.json({ users: result.rows });
}));

router.post('/users', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const role = req.body.role;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || email.length > 254
        || typeof role !== 'string'
        || !/^[a-z][a-z0-9_]{1,39}$/.test(role)) {
        return res.status(400).json({ error: 'Provide a valid email address and role.' });
    }
    if (role === 'super_admin') {
        return res.status(403).json({ error: 'The configured protected account is the only Super Admin.' });
    }

    const pool = getPool();
    const roleResult = await pool.query('SELECT name FROM admin_roles WHERE name = $1', [role]);
    if (!roleResult.rows[0]) {
        const error = new Error('Choose an existing role.');
        error.status = 400;
        throw error;
    }

    let verificationEmailStatus;
    try {
        verificationEmailStatus = await sendAdminInvitationCode(pool, {
            email,
            role,
            invitedBy: req.adminUser.id,
        });
    } catch (error) {
        console.error('New team member invitation delivery failed:', error);
        verificationEmailStatus = 'failed';
    }
    if (verificationEmailStatus === 'already_exists') {
        const error = new Error('An account already exists for this email address.');
        error.status = 409;
        throw error;
    }
    res.status(202).json({
        invitation: { email, role },
        verificationEmailStatus,
    });
}));

router.patch('/users/:id', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) {
        return res.status(400).json({ error: 'Admin user ID is invalid.' });
    }

    if (req.params.id === req.adminUser.id) {
        return res.status(400).json({ error: 'You cannot change your own account role or status.' });
    }

    const { role, active } = req.body;
    if (role === undefined && active === undefined) {
        return res.status(400).json({ error: 'Provide a role or active status to update.' });
    }
    if ((role !== undefined
        && (typeof role !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(role)))
        || (active !== undefined && typeof active !== 'boolean')) {
        return res.status(400).json({ error: 'Provide a valid role and active status.' });
    }
    const protectedSuperAdminEmail = getProtectedSuperAdminEmail();
    const pool = getPool();
    const updated = await withTransaction(pool, async (client) => {
        if (role !== undefined) {
            const roleResult = await client.query('SELECT name FROM admin_roles WHERE name = $1', [role]);
            if (!roleResult.rows[0]) {
                const error = new Error('Choose an existing role.');
                error.status = 400;
                throw error;
            }
        }
        const current = await client.query(
            'SELECT id, email, role, active, email_verified_at FROM admin_users WHERE id = $1 FOR UPDATE',
            [req.params.id],
        );
        if (!current.rows[0]) {
            const error = new Error('Admin user not found.');
            error.status = 404;
            throw error;
        }
        if (current.rows[0].role === 'super_admin'
            || current.rows[0].email.toLowerCase() === protectedSuperAdminEmail) {
            const error = new Error('The protected Super Admin account cannot be changed or disabled.');
            error.status = 409;
            throw error;
        }

        const nextRole = role === undefined ? current.rows[0].role : role;
        const nextActive = active === undefined ? current.rows[0].active : active;
        if (nextRole === 'super_admin') {
            const error = new Error('The configured protected account is the only Super Admin.');
            error.status = 403;
            throw error;
        }
        const result = await client.query(
            `UPDATE admin_users
             SET role = $1, active = $2,
                 auth_version = auth_version + CASE
                     WHEN role IS DISTINCT FROM $1 OR active IS DISTINCT FROM $2 THEN 1
                     ELSE 0
                 END,
                 updated_at = NOW()
             WHERE id = $3
             RETURNING id, email, role, active, auth_version, email_verified_at, created_at`,
            [nextRole, nextActive, req.params.id],
        );
        await client.query(
            `UPDATE page_clients
             SET active = CASE WHEN $2 THEN active ELSE FALSE END,
                 auth_version = auth_version + 1,
                 updated_at = NOW()
             WHERE admin_user_id = $1`,
            [result.rows[0].id, nextActive],
        );
        await client.query(
            `UPDATE page_client_login_otps
             SET consumed_at = NOW()
             WHERE client_id IN (
                 SELECT id FROM page_clients WHERE admin_user_id = $1
             ) AND consumed_at IS NULL`,
            [result.rows[0].id],
        );
        await client.query(
            `UPDATE page_client_login_links
             SET consumed_at = NOW()
             WHERE client_id IN (
                 SELECT id FROM page_clients WHERE admin_user_id = $1
             ) AND consumed_at IS NULL`,
            [result.rows[0].id],
        );
        await ensureAdminPageClient(client, result.rows[0]);
        await writeAuditLog(client, req.adminUser.id, 'user.updated', {
            userId: result.rows[0].id,
            role: nextRole,
            active: nextActive,
        });
        return result.rows[0];
    });

    let verificationEmailStatus = null;
    if (updated.active && !updated.email_verified_at) {
        try {
            verificationEmailStatus = await sendAdminVerificationLink(pool, updated);
        } catch (error) {
            console.error('Team member role was saved but verification email delivery failed:', error);
            verificationEmailStatus = 'failed';
        }
    }

    res.json({ user: updated, verificationEmailStatus });
}));

router.delete('/users/:id', authenticate, requirePermissions('users.manage'), asyncHandler(async (req, res) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) {
        return res.status(400).json({ error: 'Admin user ID is invalid.' });
    }
    if (req.params.id === req.adminUser.id) {
        return res.status(400).json({ error: 'You cannot remove your own account.' });
    }

    const protectedSuperAdminEmail = getProtectedSuperAdminEmail();
    await withTransaction(getPool(), async (client) => {
        const current = await client.query(
            'SELECT id, email, role, active FROM admin_users WHERE id = $1 FOR UPDATE',
            [req.params.id],
        );
        if (!current.rows[0]) {
            const error = new Error('Admin user not found.');
            error.status = 404;
            throw error;
        }
        if (current.rows[0].role === 'super_admin'
            || current.rows[0].email.toLowerCase() === protectedSuperAdminEmail) {
            const error = new Error('The protected Super Admin account cannot be removed.');
            error.status = 409;
            throw error;
        }

        await client.query(
            `UPDATE page_client_login_otps
             SET consumed_at = NOW()
             WHERE client_id IN (
                 SELECT id FROM page_clients WHERE admin_user_id = $1
             ) AND consumed_at IS NULL`,
            [current.rows[0].id],
        );
        await client.query(
            `UPDATE page_client_login_links
             SET consumed_at = NOW()
             WHERE client_id IN (
                 SELECT id FROM page_clients WHERE admin_user_id = $1
             ) AND consumed_at IS NULL`,
            [current.rows[0].id],
        );
        await client.query(
            `UPDATE page_clients
             SET active = FALSE, admin_user_id = NULL,
                 auth_version = auth_version + 1, updated_at = NOW()
             WHERE admin_user_id = $1`,
            [current.rows[0].id],
        );
        await client.query('DELETE FROM admin_users WHERE id = $1', [req.params.id]);
        await writeAuditLog(client, req.adminUser.id, 'user.deleted', {
            userId: current.rows[0].id,
            role: current.rows[0].role,
        });
    });
    res.status(204).end();
}));

router.get('/workflows', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    const result = await getPool().query(
        `SELECT id, name, template_key AS "templateKey", enabled, created_at, updated_at
         FROM admin_workflows
         ORDER BY created_at ASC`,
    );
    res.json({
        workflows: result.rows,
        templates: Object.values(WORKFLOW_TEMPLATES),
    });
}));

router.post('/workflows', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    const workflow = normalizeWorkflowInput(req.body);
    const created = await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `INSERT INTO admin_workflows (name, template_key, created_by, updated_by)
             VALUES ($1, $2, $3, $3)
             RETURNING id, name, template_key AS "templateKey", enabled, created_at, updated_at`,
            [workflow.name, workflow.templateKey, req.adminUser.id],
        );
        await writeAuditLog(client, req.adminUser.id, 'workflow.created', {
            workflowId: result.rows[0].id,
            templateKey: workflow.templateKey,
        });
        return result.rows[0];
    });
    res.status(201).json({ workflow: created });
}));

router.patch('/workflows/:id', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) {
        return res.status(400).json({ error: 'Workflow ID is invalid.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)
        || Object.keys(req.body).some((key) => !['name', 'enabled'].includes(key))) {
        return res.status(400).json({ error: 'Workflow updates contain an unsupported field.' });
    }
    const { name, enabled } = req.body;
    if (name === undefined && enabled === undefined) {
        return res.status(400).json({ error: 'Provide a workflow name or enabled status to update.' });
    }
    if ((name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80))
        || (enabled !== undefined && typeof enabled !== 'boolean')) {
        return res.status(400).json({ error: 'Provide a valid workflow name and enabled status.' });
    }

    const updated = await withTransaction(getPool(), async (client) => {
        const current = await client.query(
            'SELECT id, name, template_key AS "templateKey", enabled FROM admin_workflows WHERE id = $1 FOR UPDATE',
            [req.params.id],
        );
        if (!current.rows[0]) {
            const error = new Error('Workflow not found.');
            error.status = 404;
            throw error;
        }
        const result = await client.query(
            `UPDATE admin_workflows
             SET name = $1, enabled = $2, updated_by = $3, updated_at = NOW()
             WHERE id = $4
             RETURNING id, name, template_key AS "templateKey", enabled, created_at, updated_at`,
            [
                name === undefined ? current.rows[0].name : name.trim(),
                enabled === undefined ? current.rows[0].enabled : enabled,
                req.adminUser.id,
                req.params.id,
            ],
        );
        await writeAuditLog(client, req.adminUser.id, 'workflow.updated', {
            workflowId: result.rows[0].id,
            templateKey: result.rows[0].templateKey,
            enabled: result.rows[0].enabled,
        });
        return result.rows[0];
    });
    res.json({ workflow: updated });
}));

router.delete('/workflows/:id', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) {
        return res.status(400).json({ error: 'Workflow ID is invalid.' });
    }
    await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `DELETE FROM admin_workflows
             WHERE id = $1
             RETURNING id, template_key AS "templateKey"`,
            [req.params.id],
        );
        if (!result.rows[0]) {
            const error = new Error('Workflow not found.');
            error.status = 404;
            throw error;
        }
        await writeAuditLog(client, req.adminUser.id, 'workflow.deleted', {
            workflowId: result.rows[0].id,
            templateKey: result.rows[0].templateKey,
        });
    });
    res.status(204).end();
}));

router.post('/workflows/:id/run', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) {
        return res.status(400).json({ error: 'Workflow ID is invalid.' });
    }
    const result = await getPool().query(
        'SELECT id, template_key AS "templateKey", enabled FROM admin_workflows WHERE id = $1',
        [req.params.id],
    );
    const workflow = result.rows[0];
    if (!workflow) {
        return res.status(404).json({ error: 'Workflow not found.' });
    }
    if (!workflow.enabled) {
        return res.status(409).json({ error: 'Enable this workflow before running it.' });
    }

    let output;
    if (workflow.templateKey === 'demo_users_api') {
        output = await runReadOnlyDemoApi();
    } else if (workflow.templateKey === 'local_page_review') {
        if (!req.adminUser.permissions.includes('pages.view')) {
            return res.status(403).json({ error: 'Your role needs Pages view permission to run this agent.' });
        }
        const pageId = req.body && req.body.pageId;
        if (typeof pageId !== 'string'
            || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pageId)) {
            throw workflowError('Choose a valid page to review.');
        }
        const pageResult = await getPool().query(
            `SELECT title, slug, nav_label AS "navLabel", blocks, status
             FROM site_pages WHERE id = $1 AND status <> 'archived'`,
            [pageId],
        );
        if (!pageResult.rows[0]) {
            return res.status(404).json({ error: 'Page not found or archived.' });
        }
        output = reviewPage(sanitizePage(pageResult.rows[0]));
    } else {
        throw workflowError('This workflow template is not supported.', 400);
    }

    await withTransaction(getPool(), async (client) => {
        await writeAuditLog(client, req.adminUser.id, 'workflow.run', {
            workflowId: workflow.id,
            templateKey: workflow.templateKey,
        });
    });
    res.json({ result: output });
}));

router.get('/uptime/targets', authenticate, requirePermissions('dashboard.view'), asyncHandler(async (req, res) => {
    const result = await getPool().query(
        `SELECT id, url, interval_minutes AS "intervalMinutes",
                last_status AS "lastStatus", last_http_status AS "lastHttpStatus",
                last_response_ms AS "lastResponseMs", last_checked_at AS "lastCheckedAt"
         FROM uptime_targets
         ORDER BY created_at DESC
         LIMIT $1`,
        [MAX_UPTIME_TARGETS],
    );
    res.json({ targets: result.rows });
}));

router.post('/uptime/targets', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)
        || Object.keys(req.body).some((key) => !['url', 'intervalMinutes'].includes(key))) {
        return res.status(400).json({ error: 'Website details contain an unsupported field.' });
    }

    let url;
    let intervalMinutes;
    try {
        url = normalizeUptimeTarget(req.body.url).href;
        intervalMinutes = normalizeIntervalMinutes(req.body.intervalMinutes);
    } catch (error) {
        return res.status(error.status || 400).json({ error: error.message });
    }

    const pool = getPool();
    const countResult = await pool.query('SELECT COUNT(*)::int AS count FROM uptime_targets');
    if (countResult.rows[0].count >= MAX_UPTIME_TARGETS) {
        return res.status(409).json({ error: `You can monitor up to ${MAX_UPTIME_TARGETS} websites.` });
    }

    try {
        const target = await withTransaction(pool, async (client) => {
            const result = await client.query(
                `INSERT INTO uptime_targets (url, interval_minutes, created_by)
                 VALUES ($1, $2, $3)
                 RETURNING id, url, interval_minutes AS "intervalMinutes",
                           last_status AS "lastStatus", last_http_status AS "lastHttpStatus",
                           last_response_ms AS "lastResponseMs", last_checked_at AS "lastCheckedAt"`,
                [url, intervalMinutes, req.adminUser.id],
            );
            await writeAuditLog(client, req.adminUser.id, 'uptime.target.created', {
                targetId: result.rows[0].id,
                intervalMinutes,
            });
            return result.rows[0];
        });
        return res.status(201).json({ target });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'That website is already being monitored.' });
        }
        throw error;
    }
}));

router.post('/uptime/targets/:id/check', authenticate, requirePermissions('dashboard.view'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Website ID is invalid.' });
    }

    const pool = getPool();
    const result = await pool.query(
        'SELECT id, url FROM uptime_targets WHERE id = $1',
        [req.params.id],
    );
    if (!result.rows[0]) {
        return res.status(404).json({ error: 'Website monitor was not found.' });
    }

    const target = await checkAndSaveUptimeTarget(pool, result.rows[0]);
    if (!target) {
        return res.status(404).json({ error: 'Website monitor was not found.' });
    }
    return res.json({ target });
}));

router.patch('/uptime/targets/:id', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Website ID is invalid.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)
        || Object.keys(req.body).length !== 1 || !Object.hasOwn(req.body, 'intervalMinutes')) {
        return res.status(400).json({ error: 'Only the check interval can be updated.' });
    }

    let intervalMinutes;
    try {
        intervalMinutes = normalizeIntervalMinutes(req.body.intervalMinutes);
    } catch (error) {
        return res.status(error.status || 400).json({ error: error.message });
    }

    const updated = await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            `UPDATE uptime_targets
             SET interval_minutes = $1, updated_at = NOW()
             WHERE id = $2
             RETURNING id, url, interval_minutes AS "intervalMinutes",
                       last_status AS "lastStatus", last_http_status AS "lastHttpStatus",
                       last_response_ms AS "lastResponseMs", last_checked_at AS "lastCheckedAt"`,
            [intervalMinutes, req.params.id],
        );
        if (!result.rows[0]) {
            const error = new Error('Website monitor was not found.');
            error.status = 404;
            throw error;
        }
        await writeAuditLog(client, req.adminUser.id, 'uptime.target.interval_updated', {
            targetId: req.params.id,
            intervalMinutes,
        });
        return result.rows[0];
    });

    return res.json({ target: updated });
}));

router.delete('/uptime/targets/:id', authenticate, requirePermissions('integrations.manage'), asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Website ID is invalid.' });
    }

    await withTransaction(getPool(), async (client) => {
        const result = await client.query(
            'DELETE FROM uptime_targets WHERE id = $1 RETURNING id',
            [req.params.id],
        );
        if (!result.rows[0]) {
            const error = new Error('Website monitor was not found.');
            error.status = 404;
            throw error;
        }
        await writeAuditLog(client, req.adminUser.id, 'uptime.target.deleted', {
            targetId: req.params.id,
        });
    });
    return res.status(204).end();
}));

router.get('/roles', authenticate, requirePermissions('users.manage', 'roles.manage'), asyncHandler(async (req, res) => {
    const result = await getPool().query(
        `SELECT name, label, description, permissions, built_in, created_at, updated_at
         FROM admin_roles
         ORDER BY built_in DESC, label ASC`,
    );
    const restrictedPermissions = new Set(SUPER_ADMIN_ONLY_PERMISSIONS);
    res.json({
        roles: result.rows,
        permissionCatalog: PERMISSION_CATALOG.filter((permission) => !restrictedPermissions.has(permission.id)),
    });
}));

router.post('/roles', authenticate, requirePermissions('roles.manage'), asyncHandler(async (req, res) => {
    let role;
    try {
        role = normalizeRoleData(req.body);
    } catch (error) {
        return res.status(error.status || 400).json({ error: error.message });
    }

    try {
        const created = await withTransaction(getPool(), async (client) => {
            const result = await client.query(
                `INSERT INTO admin_roles (name, label, description, permissions)
                 VALUES ($1, $2, $3, $4)
                 RETURNING name, label, description, permissions, built_in, created_at, updated_at`,
                [role.name, role.label, role.description, role.permissions],
            );
            await writeAuditLog(client, req.adminUser.id, 'role.created', { role: role.name });
            return result.rows[0];
        });
        return res.status(201).json({ role: created });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'A role with that name already exists.' });
        }
        throw error;
    }
}));

router.patch('/roles/:name', authenticate, requirePermissions('roles.manage'), asyncHandler(async (req, res) => {
    if (typeof req.params.name !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(req.params.name)) {
        return res.status(400).json({ error: 'Role name is invalid.' });
    }

    let changes;
    try {
        changes = normalizeRoleData(req.body, { partial: true });
    } catch (error) {
        return res.status(error.status || 400).json({ error: error.message });
    }

    try {
        const updated = await withTransaction(getPool(), async (client) => {
            const currentResult = await client.query(
                'SELECT name, label, description, permissions, built_in FROM admin_roles WHERE name = $1 FOR UPDATE',
                [req.params.name],
            );
            const current = currentResult.rows[0];
            if (!current) {
                const error = new Error('Role not found.');
                error.status = 404;
                throw error;
            }
            if (current.built_in) {
                const error = new Error('Built-in roles cannot be changed.');
                error.status = 409;
                throw error;
            }

            const nextRole = { ...current, ...changes };
            const result = await client.query(
                `UPDATE admin_roles
                 SET name = $1, label = $2, description = $3, permissions = $4, updated_at = NOW()
                 WHERE name = $5
                 RETURNING name, label, description, permissions, built_in, created_at, updated_at`,
                [nextRole.name, nextRole.label, nextRole.description, nextRole.permissions, current.name],
            );
            await writeAuditLog(client, req.adminUser.id, 'role.updated', {
                previousName: current.name,
                role: nextRole.name,
            });
            return result.rows[0];
        });
        return res.json({ role: updated });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'A role with that name already exists.' });
        }
        throw error;
    }
}));

router.delete('/roles/:name', authenticate, requirePermissions('roles.manage'), asyncHandler(async (req, res) => {
    if (typeof req.params.name !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(req.params.name)) {
        return res.status(400).json({ error: 'Role name is invalid.' });
    }

    let deleted;
    try {
        deleted = await withTransaction(getPool(), async (client) => {
            const currentResult = await client.query(
                'SELECT name, built_in FROM admin_roles WHERE name = $1 FOR UPDATE',
                [req.params.name],
            );
            const current = currentResult.rows[0];
            if (!current) {
                const error = new Error('Role not found.');
                error.status = 404;
                throw error;
            }
            if (current.built_in) {
                const error = new Error('Built-in roles cannot be deleted.');
                error.status = 409;
                throw error;
            }

            const assigned = await client.query('SELECT 1 FROM admin_users WHERE role = $1 LIMIT 1', [current.name]);
            if (assigned.rows[0]) {
                const error = new Error('Reassign team members before deleting this role.');
                error.status = 409;
                throw error;
            }

            await client.query('DELETE FROM admin_roles WHERE name = $1', [current.name]);
            await writeAuditLog(client, req.adminUser.id, 'role.deleted', { role: current.name });
            return current.name;
        });
    } catch (error) {
        if (error.code === '23503') {
            return res.status(409).json({ error: 'Reassign team members before deleting this role.' });
        }
        throw error;
    }
    res.json({ deleted: deleted });
}));

module.exports = router;
