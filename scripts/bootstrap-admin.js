require('./load-env');

const { closePool, getPool } = require('../src/admin/database');
const { ROLES } = require('../src/admin/security');

async function main() {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const role = process.env.ADMIN_ROLE || 'super_admin';
    const protectedEmail = (process.env.ADMIN_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        throw new Error('Set ADMIN_EMAIL to a valid email address.');
    }
    if (!ROLES.includes(role)) {
        throw new Error(`ADMIN_ROLE must be one of: ${ROLES.join(', ')}.`);
    }
    if (!protectedEmail || email !== protectedEmail || role !== 'super_admin') {
        throw new Error('ADMIN_EMAIL and ADMIN_ROLE must match the configured protected Super Admin account.');
    }

    const pool = getPool();
    await pool.query(
        `INSERT INTO admin_users (email, role)
         VALUES ($1, $2)
         ON CONFLICT (email) DO UPDATE
         SET role = EXCLUDED.role, active = TRUE, updated_at = NOW()`,
        [email, role],
    );
    console.log('Ensured the protected Super Admin account is available for authenticator enrollment.');
}

main()
    .catch((error) => {
        console.error('Admin account creation failed:', error);
        process.exitCode = 1;
    })
    .finally(() => closePool());
