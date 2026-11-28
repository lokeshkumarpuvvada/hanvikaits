ALTER TABLE admin_users DROP COLUMN IF EXISTS password_hash;

CREATE TABLE IF NOT EXISTS admin_login_otps (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    code_hash text NOT NULL,
    attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS admin_login_otps_user_created_idx
    ON admin_login_otps (user_id, created_at DESC);
