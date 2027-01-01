require('./load-env');

const { closePool, getPool } = require('../src/admin/database');
const { withTransaction, writeAuditLog } = require('../src/admin/audit');

async function restoreLatestSiteContent(pool, email) {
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

        const snapshot = await client.query(
            `SELECT payload
             FROM site_content_snapshots
             ORDER BY created_at DESC, id DESC
             LIMIT 1`,
        );
        if (!snapshot.rows[0]) {
            throw new Error('No website content snapshot is available.');
        }

        await client.query(
            `INSERT INTO site_content (id, payload, updated_by, updated_at)
             VALUES ('main', $1::jsonb, $2, NOW())
             ON CONFLICT (id) DO UPDATE
             SET payload = EXCLUDED.payload,
                 updated_by = EXCLUDED.updated_by,
                 updated_at = NOW()`,
            [JSON.stringify(snapshot.rows[0].payload), account.rows[0].id],
        );
        await writeAuditLog(client, account.rows[0].id, 'content.restored_latest_snapshot');
        return true;
    });
}

async function main() {
    const email = (process.env.ADMIN_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        throw new Error('Set ADMIN_SUPER_ADMIN_EMAIL to the protected Super Admin email.');
    }
    await restoreLatestSiteContent(getPool(), email);
    console.log('Latest website content snapshot restored.');
}

if (require.main === module) {
    main()
        .catch((error) => {
            console.error('Website content restore failed:', error);
            process.exitCode = 1;
        })
        .finally(() => closePool());
}

module.exports = { restoreLatestSiteContent };
