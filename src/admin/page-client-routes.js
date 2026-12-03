const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { withTransaction } = require('./audit');
const { getPool } = require('./database');
const { getMailConfig, sendPageClientLoginCode } = require('./mailer');
const { sanitizePage } = require('./pages');
const { sanitizeClientPageRevision } = require('./page-client');
const { isClientPortalRole } = require('./roles');
const {
    clearPageClientAuthCookie,
    generateLoginCode,
    getJwtSecret,
    hashPageClientLoginCode,
    setPageClientAuthCookie,
} = require('./security');
const { asyncHandler, authenticatePageClient } = require('./middleware');

const router = express.Router();
const maxCodeAttempts = 5;
const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const requestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many code requests. Try again in 15 minutes.' },
});
const verifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many verification attempts. Try again in 15 minutes.' },
});

function logClientEvent(client, clientId, event, details = {}) {
    return client.query(
        `INSERT INTO security_logs (actor_id, event, details)
         VALUES (NULL, $1, $2::jsonb)`,
        [event, JSON.stringify({ clientId, ...details })],
    );
}

function allowsClientPortalAuthentication(account) {
    if (!account.adminUserId) return true;
    return Boolean(account.adminId
        && account.adminActive
        && account.emailVerifiedAt
        && isClientPortalRole(account.role, account.permissions));
}

function getRolePageAccess(user) {
    return {
        editContent: user.permissions.includes('pages.edit'),
        editLayout: user.permissions.includes('pages.edit'),
        editIdentity: user.permissions.includes('pages.edit'),
    };
}

router.post('/auth/request-code', requestLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const pool = getPool();
    const result = await pool.query(
        `SELECT clients.id, clients.email,
                clients.admin_user_id AS "adminUserId",
                admins.id AS "adminId", admins.active AS "adminActive",
                admins.email_verified_at AS "emailVerifiedAt",
                admins.role, roles.permissions
         FROM page_clients AS clients
         LEFT JOIN admin_users AS admins ON admins.id = clients.admin_user_id
         LEFT JOIN admin_roles AS roles ON roles.name = admins.role
         WHERE clients.email = $1 AND clients.active = TRUE`,
        [email],
    );
    const pageClient = result.rows[0];
    if (!pageClient || !allowsClientPortalAuthentication(pageClient)) {
        return res.status(202).json({
            message: 'If this email has client portal access, a sign-in code has been sent.',
        });
    }
    const mailConfig = getMailConfig();

    const code = generateLoginCode();
    const codeHash = hashPageClientLoginCode(pageClient.id, code);
    const challengeId = await withTransaction(pool, async (client) => {
        const activeClient = await client.query(
            'SELECT id FROM page_clients WHERE id = $1 AND active = TRUE FOR UPDATE',
            [pageClient.id],
        );
        if (!activeClient.rows[0]) return null;

        const recentChallenges = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM page_client_login_otps
             WHERE client_id = $1 AND created_at >= NOW() - INTERVAL '15 minutes'`,
            [pageClient.id],
        );
        if (recentChallenges.rows[0].count >= 3) return null;

        await client.query(
            `UPDATE page_client_login_otps SET consumed_at = NOW()
             WHERE client_id = $1 AND consumed_at IS NULL`,
            [pageClient.id],
        );
        const created = await client.query(
            `INSERT INTO page_client_login_otps (client_id, code_hash, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
             RETURNING id`,
            [pageClient.id, codeHash],
        );
        await logClientEvent(client, pageClient.id, 'page_client.otp_requested');
        return created.rows[0].id;
    });

    if (challengeId) {
        try {
            await sendPageClientLoginCode(mailConfig, email, code);
        } catch (error) {
            await pool.query(
                'UPDATE page_client_login_otps SET consumed_at = NOW() WHERE id = $1 AND consumed_at IS NULL',
                [challengeId],
            );
            console.error('Page client sign-in code email delivery failed:', error);
            const deliveryError = new Error('Could not send the sign-in code. Check the email provider settings and try again.');
            deliveryError.status = 503;
            throw deliveryError;
        }
    }

    return res.status(202).json({
        message: 'If this email has client portal access, a sign-in code has been sent.',
    });
}));

router.post('/auth/verify-code', verifyLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const invalidCode = () => res.status(401).json({ error: 'Invalid or expired sign-in code.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return invalidCode();
    }

    const pool = getPool();
    const result = await pool.query(
        `SELECT otp.id, otp.code_hash, clients.id AS client_id,
                clients.admin_user_id AS "adminUserId",
                admins.id AS "adminId", admins.active AS "adminActive",
                admins.email_verified_at AS "emailVerifiedAt",
                admins.role, roles.permissions
         FROM page_client_login_otps AS otp
         JOIN page_clients AS clients ON clients.id = otp.client_id
         LEFT JOIN admin_users AS admins ON admins.id = clients.admin_user_id
         LEFT JOIN admin_roles AS roles ON roles.name = admins.role
         WHERE clients.email = $1 AND clients.active = TRUE
           AND otp.consumed_at IS NULL AND otp.expires_at > NOW()
           AND otp.attempts < $2
         ORDER BY otp.created_at DESC
         LIMIT 1`,
        [email, maxCodeAttempts],
    );
    const challenge = result.rows[0];
    if (!challenge || !allowsClientPortalAuthentication(challenge)) return invalidCode();

    let codeMatches = false;
    if (/^\d{6}$/.test(code)) {
        const candidateHash = Buffer.from(hashPageClientLoginCode(challenge.client_id, code), 'hex');
        const storedHash = Buffer.from(challenge.code_hash, 'hex');
        codeMatches = candidateHash.length === storedHash.length
            && crypto.timingSafeEqual(candidateHash, storedHash);
    }

    if (!codeMatches) {
        await pool.query(
            `UPDATE page_client_login_otps
             SET attempts = attempts + 1,
                 consumed_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE consumed_at END
             WHERE id = $1 AND consumed_at IS NULL
               AND expires_at > NOW() AND attempts < $2`,
            [challenge.id, maxCodeAttempts],
        );
        await pool.query(
            `INSERT INTO security_logs (actor_id, event, details)
             VALUES (NULL, 'page_client.otp_failed', $1::jsonb)`,
            [JSON.stringify({ clientId: challenge.client_id })],
        );
        return invalidCode();
    }

    const authenticatedClient = await withTransaction(pool, async (client) => {
        let adminRole = null;

        if (challenge.adminUserId) {
            const adminAccount = await client.query(
                `SELECT users.id AS "adminId", users.active AS "adminActive",
                        users.email_verified_at AS "emailVerifiedAt",
                        users.role, roles.permissions
                 FROM admin_users AS users
                 JOIN admin_roles AS roles ON roles.name = users.role
                 WHERE users.id = $1
                 FOR UPDATE OF users`,
                [challenge.adminUserId],
            );
            const currentAdmin = {
                adminUserId: challenge.adminUserId,
                ...adminAccount.rows[0],
            };
            if (!allowsClientPortalAuthentication(currentAdmin)) return null;
            adminRole = currentAdmin.role;
        }

        const clientAccount = await client.query(
            'SELECT id, admin_user_id FROM page_clients WHERE id = $1 AND active = TRUE FOR UPDATE',
            [challenge.client_id],
        );
        if (!clientAccount.rows[0]
            || clientAccount.rows[0].admin_user_id !== (challenge.adminUserId || null)) return null;

        const consumed = await client.query(
            `UPDATE page_client_login_otps AS otp SET consumed_at = NOW()
             FROM page_clients AS clients
             WHERE otp.id = $1 AND otp.client_id = clients.id
               AND clients.active = TRUE AND otp.code_hash = $2
               AND otp.consumed_at IS NULL AND otp.expires_at > NOW()
               AND otp.attempts < $3
             RETURNING clients.id, clients.email, clients.auth_version`,
            [challenge.id, hashPageClientLoginCode(challenge.client_id, code), maxCodeAttempts],
        );
        if (!consumed.rows[0]) return null;
        await logClientEvent(client, consumed.rows[0].id, 'page_client.login_succeeded');
        return {
            ...consumed.rows[0],
            isAdminTeam: Boolean(challenge.adminUserId),
            role: adminRole,
        };
    });
    if (!authenticatedClient) return invalidCode();
    setPageClientAuthCookie(res, authenticatedClient.id, authenticatedClient.auth_version);
    return res.json({
        user: {
            id: authenticatedClient.id,
            email: authenticatedClient.email,
            isAdminTeam: authenticatedClient.isAdminTeam,
            role: authenticatedClient.role,
        },
    });
}));

router.post('/auth/logout', (req, res) => {
    clearPageClientAuthCookie(res);
    res.status(204).end();
});

router.get('/auth/me', authenticatePageClient, (req, res) => {
    const { id, email, isAdminTeam, role } = req.pageClientUser;
    res.json({ user: { id, email, isAdminTeam, role } });
});

router.get('/pages', authenticatePageClient, asyncHandler(async (req, res) => {
    const result = req.pageClientUser.isAdminTeam
        ? await getPool().query(
            `SELECT p.id, p.slug, p.subdomain, p.title, p.page_type AS "pageType",
                    p.status, p.updated_at::text AS "version",
                    $1::boolean AS "editContent",
                    $1::boolean AS "editLayout",
                    $1::boolean AS "editIdentity",
                    EXISTS (
                        SELECT 1 FROM page_client_edits edits
                        WHERE edits.client_id = $2
                          AND edits.page_id = p.id
                          AND edits.status = 'pending'
                    ) AS "pendingReview"
             FROM site_pages p
             WHERE p.status <> 'archived'
             ORDER BY p.updated_at DESC, p.title ASC`,
            [req.pageClientUser.permissions.includes('pages.edit'), req.pageClientUser.id],
        )
        : await getPool().query(
            `SELECT p.id, p.slug, p.subdomain, p.title, p.page_type AS "pageType",
                    p.status, p.updated_at::text AS "version",
                    access.edit_content AS "editContent",
                    access.edit_layout AS "editLayout",
                    access.edit_identity AS "editIdentity",
                    EXISTS (
                        SELECT 1 FROM page_client_edits edits
                        WHERE edits.client_id = access.client_id
                          AND edits.page_id = access.page_id
                          AND edits.status = 'pending'
                    ) AS "pendingReview"
             FROM page_client_access access
             JOIN site_pages p ON p.id = access.page_id
             WHERE access.client_id = $1 AND p.status <> 'archived'
             ORDER BY p.updated_at DESC, p.title ASC`,
            [req.pageClientUser.id],
        );
    res.json({ pages: result.rows });
}));

router.get('/pages/:id', authenticatePageClient, asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    const result = req.pageClientUser.isAdminTeam
        ? await getPool().query(
            `SELECT p.id, p.slug, p.subdomain, p.title, p.nav_label AS "navLabel",
                    p.blocks, p.page_type AS "pageType", p.page_layout AS layout,
                    p.status, p.updated_at::text AS "version",
                    $1::boolean AS "editContent",
                    $1::boolean AS "editLayout",
                    $1::boolean AS "editIdentity",
                    EXISTS (
                        SELECT 1 FROM page_client_edits edits
                        WHERE edits.client_id = $2
                          AND edits.page_id = p.id
                          AND edits.status = 'pending'
                    ) AS "pendingReview"
             FROM site_pages p
             WHERE p.id = $3 AND p.status <> 'archived'`,
            [req.pageClientUser.permissions.includes('pages.edit'), req.pageClientUser.id, req.params.id],
        )
        : await getPool().query(
            `SELECT p.id, p.slug, p.subdomain, p.title, p.nav_label AS "navLabel",
                    p.blocks, p.page_type AS "pageType", p.page_layout AS layout,
                    p.status, p.updated_at::text AS "version",
                    access.edit_content AS "editContent",
                    access.edit_layout AS "editLayout",
                    access.edit_identity AS "editIdentity",
                    EXISTS (
                        SELECT 1 FROM page_client_edits edits
                        WHERE edits.client_id = access.client_id
                          AND edits.page_id = access.page_id
                          AND edits.status = 'pending'
                    ) AS "pendingReview"
             FROM page_client_access access
             JOIN site_pages p ON p.id = access.page_id
             WHERE access.client_id = $1 AND p.id = $2 AND p.status <> 'archived'`,
            [req.pageClientUser.id, req.params.id],
        );
    if (!result.rows[0]) {
        return res.status(404).json({ error: 'Page not found or access has not been granted.' });
    }

    const row = result.rows[0];
    const page = sanitizePage({ ...row, status: row.status });
    page.access = {
        editContent: row.editContent,
        editLayout: row.editLayout,
        editIdentity: row.editIdentity,
    };
    page.pendingReview = row.pendingReview;
    res.json({ page });
}));

router.post('/pages/:id/submit', authenticatePageClient, asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    const input = req.body;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return res.status(400).json({ error: 'Page changes must be a JSON object.' });
    }
    if (req.pageClientUser.isAdminTeam
        && !req.pageClientUser.permissions.includes('pages.edit')) {
        return res.status(403).json({ error: 'Your Admin role is read-only in the client portal.' });
    }

    const submitted = await withTransaction(getPool(), async (client) => {
        let row;
        if (req.pageClientUser.isAdminTeam) {
            const adminResult = await client.query(
                `SELECT users.id AS "adminId", users.active AS "adminActive",
                        users.email_verified_at AS "emailVerifiedAt",
                        users.role, roles.permissions
                 FROM admin_users AS users
                 JOIN admin_roles AS roles ON roles.name = users.role
                 WHERE users.id = $1
                 FOR UPDATE OF users`,
                [req.pageClientUser.adminUserId],
            );
            const currentAdmin = {
                adminUserId: req.pageClientUser.adminUserId,
                ...adminResult.rows[0],
            };
            if (!allowsClientPortalAuthentication(currentAdmin)
                || !currentAdmin.permissions.includes('pages.edit')) {
                const error = new Error('Your Admin role no longer allows editing in the client portal.');
                error.status = 403;
                throw error;
            }

            const clientAccount = await client.query(
                `SELECT id FROM page_clients
                 WHERE id = $1 AND admin_user_id = $2 AND active = TRUE
                 FOR UPDATE`,
                [req.pageClientUser.id, req.pageClientUser.adminUserId],
            );
            if (!clientAccount.rows[0]) {
                const error = new Error('Page client account is inactive or no longer exists.');
                error.status = 404;
                throw error;
            }
            const currentResult = await client.query(
                `SELECT p.id, p.slug, p.subdomain, p.title, p.nav_label AS "navLabel",
                        p.blocks, p.page_type AS "pageType", p.page_layout AS layout,
                        p.status, p.updated_at::text AS "version"
                 FROM site_pages p
                 WHERE p.id = $1 AND p.status <> 'archived'
                 FOR UPDATE`,
                [req.params.id],
            );
            row = currentResult.rows[0];
            if (row) Object.assign(row, getRolePageAccess(currentAdmin));
        } else {
            const currentResult = await client.query(
                `SELECT p.id, p.slug, p.subdomain, p.title, p.nav_label AS "navLabel",
                        p.blocks, p.page_type AS "pageType", p.page_layout AS layout,
                        p.status, p.updated_at::text AS "version",
                        access.edit_content AS "editContent",
                        access.edit_layout AS "editLayout",
                        access.edit_identity AS "editIdentity"
                 FROM page_client_access access
                 JOIN site_pages p ON p.id = access.page_id
                 JOIN page_clients clients ON clients.id = access.client_id AND clients.active = TRUE
                 WHERE access.client_id = $1 AND p.id = $2 AND p.status <> 'archived'
                 FOR UPDATE OF p, access, clients`,
                [req.pageClientUser.id, req.params.id],
            );
            row = currentResult.rows[0];
        }
        if (!row) {
            const error = new Error('Page not found or access has not been granted.');
            error.status = 404;
            throw error;
        }

        const candidate = sanitizeClientPageRevision(row, input, {
            editContent: row.editContent,
            editLayout: row.editLayout,
            editIdentity: row.editIdentity,
        });
        const result = await client.query(
            `INSERT INTO page_client_edits
                 (client_id, page_id, submitted_page, base_updated_at, status, submitted_at)
             VALUES ($1, $2, $3::jsonb, $4, 'pending', NOW())
             ON CONFLICT (client_id, page_id) WHERE status = 'pending'
             DO UPDATE SET submitted_page = EXCLUDED.submitted_page,
                           base_updated_at = EXCLUDED.base_updated_at,
                           submitted_at = NOW()
             RETURNING id, submitted_at`,
            [
                req.pageClientUser.id,
                row.id,
                JSON.stringify(candidate),
                row.version,
            ],
        );
        await logClientEvent(client, req.pageClientUser.id, 'page_client.edit_submitted', {
            editId: result.rows[0].id,
            pageId: row.id,
        });
        return result.rows[0];
    });

    res.status(202).json({
        pendingReview: true,
        submittedAt: submitted.submitted_at,
        message: 'Changes sent for admin approval. The public page has not changed yet.',
    });
}));

module.exports = router;
