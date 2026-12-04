const protectedTables = new Set([
    'admin_security_settings',
    'admin_user_invitations',
    'admin_login_links',
    'admin_login_otps',
    'admin_users',
    'page_client_login_otps',
    'page_client_login_links',
    'page_client_access',
    'page_client_edits',
    'page_clients',
    'page_views',
    'security_logs',
    'site_content',
]);

const catalogQuery = `
    SELECT
        relation.relname AS table_name,
        obj_description(relation.oid, 'pg_class') AS table_comment,
        attribute.attname AS column_name,
        pg_catalog.format_type(attribute.atttypid, attribute.atttypmod) AS data_type,
        NOT attribute.attnotnull AS nullable,
        attribute.attgenerated <> '' AS generated,
        attribute.attidentity <> '' AS identity,
        col_description(relation.oid, attribute.attnum) AS column_comment,
        EXISTS (
            SELECT 1
            FROM pg_catalog.pg_index AS primary_index
            WHERE primary_index.indrelid = relation.oid
              AND primary_index.indisprimary
              AND attribute.attnum = ANY(primary_index.indkey)
        ) AS is_primary_key
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    JOIN pg_catalog.pg_attribute AS attribute ON attribute.attrelid = relation.oid
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
    ORDER BY relation.relname, attribute.attnum
`;

function parseTableComment(comment) {
    if (typeof comment !== 'string') return null;
    const match = comment.trim().match(/^admin-ui:([^\r\n]{1,80})$/i);
    if (!match) return null;
    const label = match[1].trim();
    return label ? { label } : null;
}

function parseColumnComment(comment) {
    if (typeof comment !== 'string') return null;
    const match = comment.trim().match(/^admin-ui:(read|write)(?::([^\r\n]{1,80}))?$/i);
    if (!match) return null;
    return {
        access: match[1].toLowerCase(),
        label: (match[2] || '').trim(),
    };
}

function formatColumnLabel(columnName) {
    return columnName
        .replace(/_/g, ' ')
        .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function buildResources(catalogRows) {
    const tables = new Map();
    for (const row of catalogRows) {
        if (!tables.has(row.table_name)) {
            tables.set(row.table_name, []);
        }
        tables.get(row.table_name).push(row);
    }

    return Array.from(tables.entries()).flatMap(([id, rows]) => {
        if (id.toLowerCase().startsWith('admin_') || protectedTables.has(id.toLowerCase())) return [];
        const tableMetadata = parseTableComment(rows[0].table_comment);
        if (!tableMetadata) return [];

        const columns = rows.flatMap((row) => {
            if (/(?:password|passwd)/i.test(row.column_name)) return [];
            const metadata = parseColumnComment(row.column_comment);
            if (!metadata) return [];
            return [{
                name: row.column_name,
                label: metadata.label || formatColumnLabel(row.column_name),
                type: row.data_type,
                nullable: row.nullable,
                primaryKey: row.is_primary_key,
                editable: metadata.access === 'write'
                    && !row.is_primary_key
                    && !row.generated
                    && !row.identity,
            }];
        });
        if (columns.length === 0) return [];

        const primaryKeys = rows.filter((row) => row.is_primary_key);
        const primaryKey = primaryKeys.length === 1
            && columns.some((column) => column.name === primaryKeys[0].column_name)
            ? primaryKeys[0].column_name
            : null;

        return [{
            id,
            label: tableMetadata.label,
            columns,
            primaryKey,
            editable: Boolean(primaryKey && columns.some((column) => column.editable)),
        }];
    });
}

async function discoverResources(pool) {
    const result = await pool.query(catalogQuery);
    return buildResources(result.rows);
}

function quoteIdentifier(identifier) {
    return `"${identifier.replace(/"/g, '""')}"`;
}

function createHttpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function buildUpdateStatement(resource, rowId, updates) {
    if (!resource.primaryKey) {
        throw createHttpError(409, 'This table does not have a supported single-column primary key.');
    }
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
        throw createHttpError(400, 'Provide fields to update.');
    }

    const keys = Object.keys(updates);
    if (keys.length === 0 || keys.length > 50) {
        throw createHttpError(400, 'Provide between 1 and 50 fields to update.');
    }

    const editableColumns = new Map(
        resource.columns.filter((column) => column.editable).map((column) => [column.name, column]),
    );
    const values = [];
    const assignments = keys.map((key) => {
        const column = editableColumns.get(key);
        if (!column) {
            throw createHttpError(400, `The ${key} field is not enabled for editing.`);
        }

        const value = updates[key];
        if (value !== null
            && typeof value !== 'string'
            && typeof value !== 'number'
            && typeof value !== 'boolean') {
            throw createHttpError(400, `The ${key} field must be a string, number, boolean, or null.`);
        }
        if (typeof value === 'string' && Buffer.byteLength(value, 'utf8') > 20000) {
            throw createHttpError(400, `The ${key} field is too long.`);
        }
        if (typeof value === 'number' && !Number.isFinite(value)) {
            throw createHttpError(400, `The ${key} field must be a finite number.`);
        }
        if (value === null && !column.nullable) {
            throw createHttpError(400, `The ${key} field cannot be empty.`);
        }

        values.push(value);
        return `${quoteIdentifier(key)} = $${values.length}`;
    });

    if (typeof rowId !== 'string' || rowId.length === 0 || rowId.length > 500) {
        throw createHttpError(400, 'The record ID is invalid.');
    }
    values.push(rowId);

    const selectedColumns = resource.columns.map((column) => quoteIdentifier(column.name)).join(', ');
    const text = `UPDATE "public".${quoteIdentifier(resource.id)}
        SET ${assignments.join(', ')}
        WHERE ${quoteIdentifier(resource.primaryKey)} = $${values.length}
        RETURNING ${selectedColumns}`;

    return { text, values, updatedColumns: keys };
}

async function getResource(pool, resourceId) {
    const resources = await discoverResources(pool);
    const resource = resources.find((item) => item.id === resourceId);
    if (!resource) {
        throw createHttpError(404, 'This table is not enabled for the admin panel.');
    }
    return resource;
}

async function readResourceRows(pool, resource) {
    const columns = resource.columns.map((column) => quoteIdentifier(column.name)).join(', ');
    const orderBy = resource.primaryKey
        ? ` ORDER BY ${quoteIdentifier(resource.primaryKey)} DESC`
        : '';
    const result = await pool.query(
        `SELECT ${columns} FROM "public".${quoteIdentifier(resource.id)}${orderBy} LIMIT 100`,
    );
    return result.rows;
}

module.exports = {
    buildResources,
    buildUpdateStatement,
    discoverResources,
    getResource,
    parseColumnComment,
    parseTableComment,
    readResourceRows,
};
