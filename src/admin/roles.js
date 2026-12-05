const PERMISSION_CATALOG = [
    { id: 'dashboard.view', label: 'View dashboard' },
    { id: 'content.view', label: 'View website content' },
    { id: 'content.edit', label: 'Edit website content' },
    { id: 'pages.view', label: 'View pages' },
    { id: 'pages.edit', label: 'Create and edit pages' },
    { id: 'pages.publish', label: 'Publish, archive, and restore pages' },
    { id: 'pages.files.manage', label: 'Upload, download, and manage page files' },
    { id: 'resources.view', label: 'View database resources' },
    { id: 'resources.edit', label: 'Edit database resources' },
    { id: 'logs.view', label: 'View security logs' },
    { id: 'backups.manage', label: 'Download database backups' },
    { id: 'users.manage', label: 'Manage team accounts' },
    { id: 'roles.manage', label: 'Manage roles' },
    { id: 'integrations.manage', label: 'Manage demo workflows' },
];

const SUPER_ADMIN_ONLY_PERMISSIONS = Object.freeze([
    'pages.files.manage',
    'backups.manage',
    'users.manage',
    'roles.manage',
    'integrations.manage',
]);
const superAdminOnlyPermissionIds = new Set(SUPER_ADMIN_ONLY_PERMISSIONS);
const permissionIds = new Set(PERMISSION_CATALOG.map((permission) => permission.id));
const allPermissions = PERMISSION_CATALOG.map((permission) => permission.id);
const BUILTIN_ROLES = [
    {
        name: 'super_admin',
        label: 'Super administrator',
        description: 'Full access, including user and role management.',
        permissions: allPermissions,
    },
    {
        name: 'admin',
        label: 'Administrator',
        description: 'View analytics and security events; manage website content.',
        permissions: [
            'dashboard.view', 'content.view', 'content.edit', 'pages.view', 'pages.edit',
            'pages.publish', 'resources.view', 'resources.edit', 'logs.view',
        ],
    },
    {
        name: 'editor',
        label: 'Editor',
        description: 'View analytics and update website content.',
        permissions: [
            'dashboard.view', 'content.view', 'content.edit', 'pages.view', 'pages.edit',
            'resources.view', 'resources.edit',
        ],
    },
    {
        name: 'viewer',
        label: 'Viewer',
        description: 'Read-only access to analytics and content.',
        permissions: ['dashboard.view', 'content.view', 'pages.view', 'resources.view'],
    },
];

const clientPortalRoleNames = new Set(['super_admin', 'admin', 'editor', 'viewer']);

function isClientPortalRole(name, permissions) {
    const role = BUILTIN_ROLES.find((candidate) => candidate.name === name);
    if (!role || !clientPortalRoleNames.has(name) || !Array.isArray(permissions)) {
        return false;
    }

    const allowedPermissions = new Set(role.permissions);
    return permissions.includes('pages.view')
        && new Set(permissions).size === permissions.length
        && permissions.every((permission) => allowedPermissions.has(permission));
}

function roleError(message) {
    const error = new Error(message);
    error.status = 400;
    return error;
}

function normalizeRoleData(value, { partial = false } = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw roleError('Role details must be an object.');
    }

    const allowedFields = new Set(['name', 'label', 'description', 'permissions']);
    if (Object.keys(value).some((key) => !allowedFields.has(key))) {
        throw roleError('Role details contain an unsupported field.');
    }

    const role = {};
    if (Object.hasOwn(value, 'name')) {
        if (typeof value.name !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(value.name)) {
            throw roleError('Role name must be a lowercase identifier with 2 to 40 characters.');
        }
        role.name = value.name;
    } else if (!partial) {
        throw roleError('A role name is required.');
    }

    if (Object.hasOwn(value, 'label')) {
        if (typeof value.label !== 'string' || value.label.trim().length < 2 || value.label.trim().length > 60) {
            throw roleError('Role label must be 2 to 60 characters long.');
        }
        role.label = value.label.trim();
    } else if (!partial) {
        throw roleError('A role label is required.');
    }

    if (Object.hasOwn(value, 'description')) {
        if (typeof value.description !== 'string' || value.description.length > 300) {
            throw roleError('Role description must be 300 characters or fewer.');
        }
        role.description = value.description.trim();
    } else if (!partial) {
        role.description = '';
    }

    if (Object.hasOwn(value, 'permissions')) {
        if (!Array.isArray(value.permissions)
            || value.permissions.length > permissionIds.size
            || value.permissions.some((permission) => typeof permission !== 'string' || !permissionIds.has(permission))
            || new Set(value.permissions).size !== value.permissions.length) {
            throw roleError('Choose valid, unique permissions for this role.');
        }
        if (value.permissions.some((permission) => superAdminOnlyPermissionIds.has(permission))) {
            throw roleError('These permissions are reserved for the protected Super Admin account.');
        }
        role.permissions = value.permissions;
    } else if (!partial) {
        throw roleError('Role permissions are required.');
    }

    if (partial && Object.keys(role).length === 0) {
        throw roleError('Provide at least one role field to update.');
    }
    return role;
}

module.exports = {
    BUILTIN_ROLES,
    PERMISSION_CATALOG,
    SUPER_ADMIN_ONLY_PERMISSIONS,
    isClientPortalRole,
    normalizeRoleData,
};
