CREATE TABLE IF NOT EXISTS admin_users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    role text NOT NULL CHECK (role IN ('super_admin', 'admin', 'editor', 'viewer')),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS site_content (
    id text PRIMARY KEY,
    payload jsonb NOT NULL,
    updated_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS page_views (
    id bigserial PRIMARY KEY,
    path text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS page_views_created_at_idx ON page_views (created_at DESC);
CREATE INDEX IF NOT EXISTS page_views_path_created_at_idx ON page_views (path, created_at DESC);

CREATE TABLE IF NOT EXISTS security_logs (
    id bigserial PRIMARY KEY,
    actor_id uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    event text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS security_logs_created_at_idx ON security_logs (created_at DESC);
