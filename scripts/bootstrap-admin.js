require('./load-env');

const { closePool, getPool } = require('../src/admin/database');
const { ROLES } = require('../src/admin/security');

async function main() {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const role = process.env.ADMIN_ROLE || 'super_admin';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        throw new Error('Set ADMIN_EMAIL to a valid email address.');
    }
    if (!ROLES.includes(role)) {
        throw new Error(`ADMIN_ROLE must be one of: ${ROLES.join(', ')}.`);
    }

    const pool = getPool();
    await pool.query(
        `INSERT INTO admin_users (email, role)
         VALUES ($1, $2)`,
        [email, role],
    );
    console.log(`Created ${role} account for ${email}. Sign-in codes will be sent to this email address.`);
}

main()
    .catch((error) => {
        console.error('Admin account creation failed:', error);
        process.exitCode = 1;
    })
    .finally(() => closePool());
