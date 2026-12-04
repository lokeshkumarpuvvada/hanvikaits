const express = require('express');
const rateLimit = require('express-rate-limit');
const { withTransaction } = require('./audit');
const { getPool } = require('./database');
const { getMailConfig, sendPageClientLoginLink } = require('./mailer');
const { sanitizePage } = require('./pages');
const { sanitizeClientPageRevision } = require('./page-client');
const { streamPageFile } = require('./page-files');
const { isClientPortalRole } = require('./roles');
const {
    clearPageClientAuthCookie,
    generatePageClientLoginToken,
    getAdminOrigin,
    getJwtSecret,
    hashPageClientLoginToken,
    setPageClientAuthCookie,
} = require('./security');
const { asyncHandler, authenticatePageClient } = require('./middleware');

const router = express.Router();
const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isPageFileSlug = (value) => /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{16}$/i.test(value);
const requestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in link requests. Try again in 15 minutes.' },
});
const verifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in link attempts. Try again in 15 minutes.' },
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

async function authorizePageFiles(clientUser, pageId) {
    if (clientUser.isAdminTeam) {
        if (!clientUser.permissions.includes('pages.view')
            || !clientUser.permissions.includes('pages.files.manage')) {
            return { forbidden: true, allowed: false };
        }
        const pageResult = await getPool().query(
            `SELECT id FROM site_pages
             WHERE id = $1 AND status <> 'archived'`,
            [pageId],
        );
        return { forbidden: false, allowed: Boolean(pageResult.rows[0]) };
    } else {
        const accessResult = await getPool().query(
            `SELECT pages.id
             FROM page_client_access AS access
             JOIN page_clients AS clients
               ON clients.id = access.client_id AND clients.active = TRUE
             JOIN site_pages AS pages
               ON pages.id = access.page_id AND pages.status <> 'archived'
             WHERE access.client_id = $1 AND pages.id = $2`,
            [clientUser.id, pageId],
        );
        return { forbidden: false, allowed: Boolean(accessResult.rows[0]) };
    }
}

async function pageFilesForClient(clientUser, pageId) {
    const access = await authorizePageFiles(clientUser, pageId);
    if (!access.allowed) return { ...access, files: null };
    const fileResult = await getPool().query(
        `SELECT id, slug, original_name AS "originalName",
                content_type AS "contentType", size_bytes::text AS "sizeBytes",
                created_at AS "createdAt"
         FROM page_files
         WHERE page_id = $1
         ORDER BY created_at DESC, id DESC`,
        [pageId],
    );
    return { ...access, files: fileResult.rows };
}

function canAccessPageFiles(clientUser) {
    return !clientUser.isAdminTeam
        || (clientUser.permissions.includes('pages.view')
            && clientUser.permissions.includes('pages.files.manage'));
}

router.post('/auth/request-link', requestLimiter, asyncHandler(async (req, res) => {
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
            message: 'If this email has client portal access, a sign-in link has been sent.',
        });
    }
    const mailConfig = getMailConfig();

    const token = generatePageClientLoginToken();
    const tokenHash = hashPageClientLoginToken(token);
    const linkId = await withTransaction(pool, async (client) => {
        const activeClient = await client.query(
            'SELECT id FROM page_clients WHERE id = $1 AND active = TRUE FOR UPDATE',
            [pageClient.id],
        );
        if (!activeClient.rows[0]) return null;

        const recentChallenges = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM page_client_login_links
             WHERE client_id = $1 AND created_at >= NOW() - INTERVAL '15 minutes'`,
            [pageClient.id],
        );
        if (recentChallenges.rows[0].count >= 3) return null;

        await client.query(
            `UPDATE page_client_login_links SET consumed_at = NOW()
             WHERE client_id = $1 AND consumed_at IS NULL`,
            [pageClient.id],
        );
        const created = await client.query(
            `INSERT INTO page_client_login_links (client_id, token_hash, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
             RETURNING id`,
            [pageClient.id, tokenHash],
        );
        await logClientEvent(client, pageClient.id, 'page_client.login_link_requested');
        return created.rows[0].id;
    });

    if (!linkId) {
        return res.status(202).json({
            message: 'If this email has client portal access, a sign-in link has been sent.',
        });
    }

    const adminPath = process.env.NODE_ENV === 'production' ? '/admin' : '';
    const loginUrl = `${getAdminOrigin()}${adminPath}/client/verify#token=${token}`;
    try {
        await sendPageClientLoginLink(mailConfig, email, loginUrl);
    } catch (error) {
        await pool.query(
            'UPDATE page_client_login_links SET consumed_at = NOW() WHERE id = $1 AND consumed_at IS NULL',
            [linkId],
        );
        console.error('Page client sign-in link email delivery failed:', error);
        const deliveryError = new Error('Could not send the sign-in link. Check the email provider settings and try again.');
        deliveryError.status = 503;
        throw deliveryError;
    }

    return res.status(202).json({
        message: 'If this email has client portal access, a sign-in link has been sent.',
    });
}));

router.post('/auth/verify-link', verifyLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
    const invalidLink = () => res.status(401).json({
        error: 'This sign-in link is invalid, expired, or already used.',
    });
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return invalidLink();

    const pool = getPool();
    const tokenHash = hashPageClientLoginToken(token);
    const result = await pool.query(
        `SELECT link.id, link.token_hash, clients.id AS client_id,
                clients.admin_user_id AS "adminUserId",
                admins.id AS "adminId", admins.active AS "adminActive",
                admins.email_verified_at AS "emailVerifiedAt",
                admins.role, roles.permissions
         FROM page_client_login_links AS link
         JOIN page_clients AS clients ON clients.id = link.client_id
         LEFT JOIN admin_users AS admins ON admins.id = clients.admin_user_id
         LEFT JOIN admin_roles AS roles ON roles.name = admins.role
         WHERE link.token_hash = $1 AND clients.active = TRUE
           AND link.consumed_at IS NULL AND link.expires_at > NOW()
         LIMIT 1`,
        [tokenHash],
    );
    const challenge = result.rows[0];
    if (!challenge || !allowsClientPortalAuthentication(challenge)) return invalidLink();

    const authenticatedClient = await withTransaction(pool, async (client) => {
        let adminRole = null;
        let adminPermissions = [];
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
            adminPermissions = currentAdmin.permissions;
        }

        const activeClient = await client.query(
            `SELECT id, email, auth_version, admin_user_id AS "adminUserId"
             FROM page_clients
             WHERE id = $1 AND active = TRUE
             FOR UPDATE`,
            [challenge.client_id],
        );
        if (!activeClient.rows[0]
            || (activeClient.rows[0].adminUserId || null) !== (challenge.adminUserId || null)) return null;

        const activeLink = await client.query(
            `SELECT id
             FROM page_client_login_links
             WHERE id = $1 AND client_id = $2 AND token_hash = $3
               AND consumed_at IS NULL AND expires_at > NOW()
             FOR UPDATE`,
            [challenge.id, challenge.client_id, tokenHash],
        );
        if (!activeLink.rows[0]) return null;

        const consumed = await client.query(
            `UPDATE page_client_login_links
             SET consumed_at = NOW()
             WHERE id = $1 AND token_hash = $2
               AND consumed_at IS NULL AND expires_at > NOW()
             RETURNING id`,
            [challenge.id, tokenHash],
        );
        if (!consumed.rows[0]) return null;
        await logClientEvent(client, activeClient.rows[0].id, 'page_client.login_link_succeeded');
        return {
            ...activeClient.rows[0],
            isAdminTeam: Boolean(activeClient.rows[0].adminUserId),
            role: adminRole,
            permissions: adminPermissions,
        };
    });
    if (!authenticatedClient) return invalidLink();
    setPageClientAuthCookie(res, authenticatedClient.id, authenticatedClient.auth_version);
    return res.json({
        user: {
            id: authenticatedClient.id,
            email: authenticatedClient.email,
            isAdminTeam: authenticatedClient.isAdminTeam,
            role: authenticatedClient.role,
            canAccessPageFiles: canAccessPageFiles(authenticatedClient),
        },
    });
}));

router.post('/auth/logout', (req, res) => {
    clearPageClientAuthCookie(res);
    res.status(204).end();
});

router.get('/auth/me', authenticatePageClient, (req, res) => {
    const { id, email, isAdminTeam, role } = req.pageClientUser;
    res.json({
        user: {
            id,
            email,
            isAdminTeam,
            role,
            canAccessPageFiles: canAccessPageFiles(req.pageClientUser),
        },
    });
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

router.get('/pages/:id/files', authenticatePageClient, asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Page ID is invalid.' });
    }
    const result = await pageFilesForClient(req.pageClientUser, req.params.id);
    if (result.forbidden) {
        return res.status(403).json({ error: 'Your role is not permitted to access page files.' });
    }
    if (!result.files) {
        return res.status(404).json({ error: 'Page not found or access has not been granted.' });
    }
    res.json({ files: result.files });
}));

router.get('/page-files/:slug', authenticatePageClient, asyncHandler(async (req, res) => {
    if (!isPageFileSlug(req.params.slug)) {
        return res.status(400).json({ error: 'File URL slug is invalid.' });
    }
    const result = await getPool().query(
        `SELECT files.id, files.slug, files.storage_key AS "storageKey",
                files.page_id AS "pageId"
         FROM page_files AS files
         JOIN site_pages AS pages ON pages.id = files.page_id
         WHERE files.slug = $1 AND pages.status <> 'archived'`,
        [req.params.slug],
    );
    const file = result.rows[0];
    if (!file) {
        return res.status(404).json({ error: 'Page file not found.' });
    }
    const access = await authorizePageFiles(req.pageClientUser, file.pageId);
    if (access.forbidden) {
        return res.status(403).json({ error: 'Your role is not permitted to access page files.' });
    }
    if (!access.allowed) {
        return res.status(404).json({ error: 'Page file not found or access has not been granted.' });
    }
    await streamPageFile(res, file);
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
