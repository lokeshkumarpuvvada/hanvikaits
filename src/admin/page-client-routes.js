const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { withTransaction } = require('./audit');
const { getPool } = require('./database');
const { getMailConfig, sendPageClientLoginCode } = require('./mailer');
const { sanitizePage } = require('./pages');
const { sanitizeClientPageRevision } = require('./page-client');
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

router.post('/auth/request-code', requestLimiter, asyncHandler(async (req, res) => {
    getJwtSecret();
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const pool = getPool();
    const mailConfig = getMailConfig();
    const result = await pool.query(
        'SELECT id, email FROM page_clients WHERE email = $1 AND active = TRUE',
        [email],
    );
    const pageClient = result.rows[0];
    if (!pageClient) {
        return res.status(202).json({
            message: 'If this email has page editor access, a sign-in code has been sent.',
        });
    }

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
        message: 'If this email has page editor access, a sign-in code has been sent.',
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
        `SELECT otp.id, otp.code_hash, clients.id AS client_id
         FROM page_client_login_otps AS otp
         JOIN page_clients AS clients ON clients.id = otp.client_id
         WHERE clients.email = $1 AND clients.active = TRUE
           AND otp.consumed_at IS NULL AND otp.expires_at > NOW()
           AND otp.attempts < $2
         ORDER BY otp.created_at DESC
         LIMIT 1`,
        [email, maxCodeAttempts],
    );
    const challenge = result.rows[0];
    if (!challenge) return invalidCode();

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

    const consumed = await pool.query(
        `UPDATE page_client_login_otps AS otp SET consumed_at = NOW()
         FROM page_clients AS clients
         WHERE otp.id = $1 AND otp.client_id = clients.id
           AND clients.active = TRUE AND otp.code_hash = $2
           AND otp.consumed_at IS NULL AND otp.expires_at > NOW()
           AND otp.attempts < $3
         RETURNING clients.id, clients.email, clients.auth_version`,
        [challenge.id, hashPageClientLoginCode(challenge.client_id, code), maxCodeAttempts],
    );
    const authenticatedClient = consumed.rows[0];
    if (!authenticatedClient) return invalidCode();

    await pool.query(
        `INSERT INTO security_logs (actor_id, event, details)
         VALUES (NULL, 'page_client.login_succeeded', $1::jsonb)`,
        [JSON.stringify({ clientId: authenticatedClient.id })],
    );
    setPageClientAuthCookie(res, authenticatedClient.id, authenticatedClient.auth_version);
    return res.json({
        user: { id: authenticatedClient.id, email: authenticatedClient.email },
    });
}));

router.post('/auth/logout', (req, res) => {
    clearPageClientAuthCookie(res);
    res.status(204).end();
});

router.get('/auth/me', authenticatePageClient, (req, res) => {
    res.json({ user: req.pageClientUser });
});

router.get('/pages', authenticatePageClient, asyncHandler(async (req, res) => {
    const result = await getPool().query(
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
    const result = await getPool().query(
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

    const submitted = await withTransaction(getPool(), async (client) => {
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
        const row = currentResult.rows[0];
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
