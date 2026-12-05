const assert = require('node:assert/strict');
const test = require('node:test');
const { setAdminPassword } = require('../scripts/set-admin-password');

test('CLI password reset increments auth_version to invalidate existing sessions', async () => {
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const email = 'admin@example.test';
    const password = 'Replacement-admin-password-2026';
    let updateSql = '';
    let updatedPasswordHash;
    let authVersion = 4;
    const client = {
        async query(query, params = []) {
            const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
            if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
            if (sql.startsWith('update admin_users set password_hash = $1')) {
                updateSql = sql;
                updatedPasswordHash = params[0];
                assert.equal(params[1], email);
                authVersion += 1;
                return { rows: [{ id: adminId }] };
            }
            if (sql.startsWith('insert into security_logs')) return { rows: [] };
            throw new Error(`Unexpected test SQL: ${sql}`);
        },
        release() {},
    };

    await setAdminPassword({ connect: async () => client }, email, password);

    assert.match(updateSql, /auth_version = auth_version \+ 1/);
    assert.notEqual(updatedPasswordHash, password);
    assert.equal(authVersion, 5);
});
