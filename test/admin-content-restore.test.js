const assert = require('node:assert/strict');
const test = require('node:test');
const { restoreLatestSiteContent } = require('../scripts/restore-latest-site-content');

test('latest website snapshot restores main content and writes an audit event', async () => {
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const payload = { site: { name: 'Recovered Hanvika' } };
    let restoredPayload;
    let auditEvent;
    const client = {
        async query(query, params = []) {
            const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
            if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
            if (sql.startsWith('select id from admin_users')) {
                return { rows: [{ id: adminId }] };
            }
            if (sql.startsWith('select payload from site_content_snapshots')) {
                return { rows: [{ payload }] };
            }
            if (sql.startsWith('insert into site_content')) {
                restoredPayload = JSON.parse(params[0]);
                assert.equal(params[1], adminId);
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

    await restoreLatestSiteContent({ connect: async () => client }, 'owner@example.test');

    assert.deepEqual(restoredPayload, payload);
    assert.equal(auditEvent, 'content.restored_latest_snapshot');
});
