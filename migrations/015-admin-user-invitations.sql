CREATE TABLE IF NOT EXISTS admin_user_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    role text NOT NULL REFERENCES admin_roles(name) ON UPDATE CASCADE ON DELETE RESTRICT,
    invited_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    token_hash text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS admin_user_invitations_email_created_idx
    ON admin_user_invitations (email, created_at DESC);
