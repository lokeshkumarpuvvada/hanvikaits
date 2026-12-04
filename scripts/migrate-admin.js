const fs = require('node:fs/promises');
const path = require('node:path');
require('./load-env');

const siteData = require('../src/data/siteData');
const { closePool, getPool } = require('../src/admin/database');

async function main() {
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
    ]) {
        const migration = await fs.readFile(
            path.join(__dirname, '..', 'migrations', migrationName),
            'utf8',
        );
        await pool.query(migration);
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
