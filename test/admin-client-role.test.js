const assert = require('node:assert/strict');
const test = require('node:test');
const { BUILTIN_ROLES, isClientPortalRole } = require('../src/admin/roles');

test('client portal eligibility is limited to approved built-in roles and their permissions', () => {
    for (const role of BUILTIN_ROLES) {
        assert.equal(isClientPortalRole(role.name, role.permissions), true);
    }

    const viewer = BUILTIN_ROLES.find((role) => role.name === 'viewer');
    assert.equal(isClientPortalRole('custom_viewer', viewer.permissions), false);
    assert.equal(isClientPortalRole('viewer', [...viewer.permissions, 'pages.edit']), false);
    assert.equal(isClientPortalRole('viewer', viewer.permissions.filter((permission) => permission !== 'pages.view')), false);
});
