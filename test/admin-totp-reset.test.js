const assert = require('node:assert/strict');
const test = require('node:test');
const { resetSuperAdminTotp } = require('../scripts/reset-super-admin-totp');

test('TOTP reset clears only the protected Super Admin authenticator state', async () => {
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    let authVersion = 3;
    let totpSecretCleared = false;
    let recoveryCodesCleared = false;
    let auditEvent = '';
    const client = {
        async query(query, params = []) {
            const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
            if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
            if (sql.startsWith('select id from admin_users')) {
                return { rows: [{ id: adminId }] };
            }
            if (sql.startsWith('update admin_users set totp_secret_encrypted = null')) {
                totpSecretCleared = true;
                authVersion += 1;
                assert.equal(params[0], adminId);
                return { rows: [] };
            }
            if (sql.startsWith('delete from admin_totp_recovery_codes')) {
                recoveryCodesCleared = true;
                assert.equal(params[0], adminId);
                return { rows: [] };
            }
            if (sql.startsWith('insert into security_logs')) {
                auditEvent = params[1];
                return { rows: [] };
            }
            throw new Error(`Unexpected test SQL: ${sql}`);
        },
        release() {},
    };

    const resetId = await resetSuperAdminTotp({ connect: async () => client }, 'owner@example.test');

    assert.equal(resetId, adminId);
    assert.equal(totpSecretCleared, true);
    assert.equal(recoveryCodesCleared, true);
    assert.equal(authVersion, 4);
    assert.equal(auditEvent, 'auth.totp_reset_for_reenrollment');
});
