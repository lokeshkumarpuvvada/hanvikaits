CREATE TABLE IF NOT EXISTS admin_roles (
    name text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9_]{1,39}$'),
    label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 60),
    description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
    permissions text[] NOT NULL DEFAULT '{}',
    built_in boolean NOT NULL DEFAULT FALSE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO admin_roles (name, label, description, permissions, built_in)
VALUES
    ('super_admin', 'Super administrator', 'Full access, including user and role management.',
        ARRAY['dashboard.view', 'content.view', 'content.edit', 'pages.view', 'pages.edit', 'pages.publish',
              'resources.view', 'resources.edit', 'logs.view', 'backups.manage', 'users.manage', 'roles.manage'], TRUE),
    ('admin', 'Administrator', 'View analytics and security events; manage website content.',
        ARRAY['dashboard.view', 'content.view', 'content.edit', 'pages.view', 'pages.edit', 'pages.publish',
              'resources.view', 'resources.edit', 'logs.view'], TRUE),
    ('editor', 'Editor', 'View analytics and update website content.',
        ARRAY['dashboard.view', 'content.view', 'content.edit', 'pages.view', 'pages.edit',
              'resources.view', 'resources.edit'], TRUE),
    ('viewer', 'Viewer', 'Read-only access to analytics and content.',
        ARRAY['dashboard.view', 'content.view', 'pages.view', 'resources.view'], TRUE)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE admin_users DROP CONSTRAINT IF EXISTS admin_users_role_check;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'admin_users'::regclass
          AND conname = 'admin_users_role_fkey'
    ) THEN
        ALTER TABLE admin_users
            ADD CONSTRAINT admin_users_role_fkey
            FOREIGN KEY (role) REFERENCES admin_roles(name)
            ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END $$;
