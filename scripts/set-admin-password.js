require('./load-env');

const { withTransaction, writeAuditLog } = require('../src/admin/audit');
const { closePool, getPool } = require('../src/admin/database');
const { hashPassword } = require('../src/admin/security');

async function main() {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        throw new Error('Set ADMIN_EMAIL to the active admin account email.');
    }
    const passwordHash = await hashPassword(password);
    const pool = getPool();

    await withTransaction(pool, async (client) => {
        const result = await client.query(
            'UPDATE admin_users SET password_hash = $1, updated_at = NOW() WHERE email = $2 AND active = TRUE RETURNING id',
            [passwordHash, email],
        );
        if (!result.rows[0]) {
            throw new Error('No active admin account was found for ADMIN_EMAIL.');
        }
        await writeAuditLog(client, result.rows[0].id, 'auth.password_set');
    });

    console.log(`Password sign-in enabled for ${email}.`);
}

main()
    .catch((error) => {
        console.error('Admin password setup failed:', error);
        process.exitCode = 1;
    })
    .finally(() => closePool());
