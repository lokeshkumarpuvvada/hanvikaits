UPDATE admin_roles
SET permissions = ARRAY(
        SELECT current_permission.permission
        FROM unnest(admin_roles.permissions) AS current_permission(permission)
        WHERE current_permission.permission <> ALL (ARRAY[
            'pages.files.manage',
            'backups.manage',
            'users.manage',
            'roles.manage',
            'integrations.manage'
        ]::text[])
    ),
    updated_at = NOW()
WHERE name <> 'super_admin'
  AND permissions && ARRAY[
      'pages.files.manage',
      'backups.manage',
      'users.manage',
      'roles.manage',
      'integrations.manage'
  ]::text[];
