const fs = require('node:fs/promises');
const path = require('node:path');
require('./load-env');

const siteData = require('../src/data/siteData');
const { closePool, getPool } = require('../src/admin/database');

async function main() {
    const protectedSuperAdminEmail = (process.env.ADMIN_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(protectedSuperAdminEmail)
        || protectedSuperAdminEmail.length > 254) {
        throw new Error('Set ADMIN_SUPER_ADMIN_EMAIL to the protected Super Admin email.');
    }

    const pool = getPool();
    for (const migrationName of [
        '001-admin.sql',
        '002-admin-email-otp.sql',
        '003-admin-password-login.sql',
        '004-pages-and-theme.sql',
        '005-admin-email-change.sql',
        '006-admin-session-version.sql',
        '007-admin-roles.sql',
        '008-admin-workflows.sql',
        '009-page-subdomains.sql',
        '010-uptime-targets.sql',
        '011-page-shells.sql',
        '012-page-clients.sql',
        '013-admin-client-portal-role-auth.sql',
        '014-admin-email-verification-links.sql',
        '015-admin-user-invitations.sql',
        '016-page-client-login-links.sql',
        '017-admin-login-links.sql',
        '018-page-files.sql',
        '019-admin-invitation-otp-and-super-admin.sql',
        '020-admin-totp-mfa.sql',
        '021-admin-push-approval.sql',
        '022-admin-push-device-metadata.sql',
        '023-super-admin-only-permissions.sql',
        '024-site-content-snapshots.sql',
    ]) {
        const migration = await fs.readFile(
            path.join(__dirname, '..', 'migrations', migrationName),
            'utf8',
        );
        await pool.query(migration);
    }
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('ALTER TABLE admin_users DISABLE TRIGGER admin_users_protected_super_admin');
        await client.query(
            `INSERT INTO admin_security_settings (singleton, protected_super_admin_email)
             VALUES (TRUE, $1)
             ON CONFLICT (singleton) DO UPDATE
             SET protected_super_admin_email = EXCLUDED.protected_super_admin_email`,
            [protectedSuperAdminEmail],
        );
        await client.query(
            `UPDATE admin_users
             SET role = 'admin', auth_version = auth_version + 1, updated_at = NOW()
             WHERE role = 'super_admin' AND lower(email) <> $1`,
            [protectedSuperAdminEmail],
        );
        await client.query(
            `UPDATE admin_user_invitations
             SET role = 'admin'
             WHERE role = 'super_admin' AND lower(email) <> $1
               AND consumed_at IS NULL`,
            [protectedSuperAdminEmail],
        );
        const protectedAccounts = await client.query(
            'SELECT id FROM admin_users WHERE lower(email) = $1 ORDER BY id FOR UPDATE',
            [protectedSuperAdminEmail],
        );
        if (protectedAccounts.rows.length > 1) {
            throw new Error('More than one admin account matches ADMIN_SUPER_ADMIN_EMAIL.');
        }
        if (protectedAccounts.rows[0]) {
            await client.query(
                `UPDATE admin_users
                 SET email = $1, role = 'super_admin', active = TRUE, updated_at = NOW()
                 WHERE id = $2`,
                [protectedSuperAdminEmail, protectedAccounts.rows[0].id],
            );
        } else {
            await client.query(
                `INSERT INTO admin_users (email, role)
                 VALUES ($1, 'super_admin')`,
                [protectedSuperAdminEmail],
            );
        }
        await client.query('ALTER TABLE admin_users ENABLE TRIGGER admin_users_protected_super_admin');
        await client.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS admin_users_single_super_admin_idx
             ON admin_users (role) WHERE role = 'super_admin'`,
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    await pool.query(
        `INSERT INTO site_content (id, payload)
         VALUES ('main', $1::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [JSON.stringify(siteData)],
    );
    console.log('Admin database schema is ready; existing content is preserved.');
}

main()
    .catch((error) => {
        console.error('Admin database migration failed:', error);
        process.exitCode = 1;
    })
    .finally(() => closePool());
