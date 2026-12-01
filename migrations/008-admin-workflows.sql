UPDATE admin_roles
SET permissions = array_append(permissions, 'integrations.manage'),
    updated_at = NOW()
WHERE name = 'super_admin'
  AND NOT ('integrations.manage' = ANY(permissions));

CREATE TABLE IF NOT EXISTS admin_workflows (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
    template_key text NOT NULL CHECK (template_key IN ('demo_users_api', 'local_page_review')),
    enabled boolean NOT NULL DEFAULT FALSE,
    created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    updated_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_workflows_created_at_idx ON admin_workflows (created_at DESC);

INSERT INTO admin_workflows (name, template_key)
SELECT 'Read-only demo API', 'demo_users_api'
WHERE NOT EXISTS (
    SELECT 1 FROM admin_workflows WHERE template_key = 'demo_users_api'
);

INSERT INTO admin_workflows (name, template_key)
SELECT 'Local page review agent', 'local_page_review'
WHERE NOT EXISTS (
    SELECT 1 FROM admin_workflows WHERE template_key = 'local_page_review'
);
