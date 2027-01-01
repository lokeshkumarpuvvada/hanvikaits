require('./load-env');

const { withTransaction, writeAuditLog } = require('../src/admin/audit');
const { closePool, getPool } = require('../src/admin/database');

async function resetSuperAdminTotp(pool, email) {
    return withTransaction(pool, async (client) => {
        const account = await client.query(
            `SELECT id
             FROM admin_users
             WHERE lower(email) = $1 AND role = 'super_admin' AND active = TRUE
             FOR UPDATE`,
            [email],
        );
        if (!account.rows[0]) {
            throw new Error('The protected Super Admin account was not found.');
        }

        await client.query(
            `UPDATE admin_users
             SET totp_secret_encrypted = NULL,
                 totp_enabled_at = NULL,
                 totp_last_used_step = -1,
                 auth_version = auth_version + 1,
                 updated_at = NOW()
             WHERE id = $1`,
            [account.rows[0].id],
        );
        await client.query(
            'DELETE FROM admin_totp_recovery_codes WHERE user_id = $1',
            [account.rows[0].id],
        );
        await writeAuditLog(client, account.rows[0].id, 'auth.totp_reset_for_reenrollment');
        return account.rows[0].id;
    });
}

async function main() {
    const email = (process.env.ADMIN_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        throw new Error('Set ADMIN_SUPER_ADMIN_EMAIL to the protected Super Admin email.');
    }
    await resetSuperAdminTotp(getPool(), email);
    console.log(`Super Admin authenticator setup was reset for ${email}.`);
}

if (require.main === module) {
    main()
        .catch((error) => {
            console.error('Super Admin authenticator reset failed:', error);
            process.exitCode = 1;
        })
        .finally(() => closePool());
}

module.exports = { resetSuperAdminTotp };
