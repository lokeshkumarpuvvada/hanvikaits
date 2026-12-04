const assert = require('node:assert/strict');
const test = require('node:test');
const { buildResources, buildUpdateStatement } = require('../src/admin/schema');

function column(table, columnName, options = {}) {
    return {
        table_name: table,
        table_comment: Object.hasOwn(options, 'tableComment') ? options.tableComment : 'admin-ui:Projects',
        column_name: columnName,
        column_comment: Object.hasOwn(options, 'columnComment') ? options.columnComment : 'admin-ui:read',
        data_type: options.dataType || 'text',
        nullable: options.nullable ?? true,
        generated: options.generated || false,
        identity: options.identity || false,
        is_primary_key: options.primaryKey || false,
    };
}

test('database resources require explicit table and column opt-in', () => {
    const resources = buildResources([
        column('projects', 'id', { primaryKey: true }),
        column('projects', 'name', { columnComment: 'admin-ui:write:Project name' }),
        column('projects', 'password_hash', { columnComment: 'admin-ui:read' }),
        column('projects', 'private_notes', { columnComment: null }),
        column('unregistered', 'name', { tableComment: null }),
        column('admin_users', 'email', { tableComment: 'admin-ui:User accounts' }),
        column('ADMIN_USERS', 'email', { tableComment: 'admin-ui:Impersonator' }),
    ]);

    assert.equal(resources.length, 1);
    assert.equal(resources[0].id, 'projects');
    assert.equal(resources[0].label, 'Projects');
    assert.equal(resources[0].primaryKey, 'id');
    assert.deepEqual(resources[0].columns.map((item) => item.name), ['id', 'name']);
    assert.equal(resources[0].columns[0].editable, false);
    assert.equal(resources[0].columns[1].label, 'Project name');
    assert.equal(resources[0].columns[1].editable, true);
});

test('database resources without a marked single primary key remain read-only', () => {
    const resources = buildResources([
        column('legacy_items', 'id', { primaryKey: true, columnComment: null }),
        column('legacy_items', 'name', { columnComment: 'admin-ui:write' }),
        column('composite_items', 'tenant_id', { primaryKey: true }),
        column('composite_items', 'item_id', { primaryKey: true }),
        column('composite_items', 'name', { columnComment: 'admin-ui:write' }),
    ]);

    assert.equal(resources.find((item) => item.id === 'legacy_items').primaryKey, null);
    assert.equal(resources.find((item) => item.id === 'legacy_items').editable, false);
    assert.equal(resources.find((item) => item.id === 'composite_items').primaryKey, null);
    assert.equal(resources.find((item) => item.id === 'composite_items').editable, false);
});

test('resource updates parameterize values and reject unapproved fields', () => {
    const [resource] = buildResources([
        column('projects', 'id', { primaryKey: true }),
        column('projects', 'name', { columnComment: 'admin-ui:write' }),
    ]);
    const statement = buildUpdateStatement(resource, '1', { name: 'Updated project' });

    assert.match(statement.text, /UPDATE "public"\."projects"/);
    assert.match(statement.text, /"name" = \$1/);
    assert.deepEqual(statement.values, ['Updated project', '1']);
    assert.throws(
        () => buildUpdateStatement(resource, '1', { id: '2' }),
        /not enabled for editing/i,
    );
    assert.throws(
        () => buildUpdateStatement(resource, '1', { name: { unexpected: true } }),
        /must be a string, number, boolean, or null/i,
    );
});
