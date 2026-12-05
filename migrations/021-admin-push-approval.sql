CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    endpoint_hash text NOT NULL,
    subscription_encrypted text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, endpoint_hash)
);

CREATE TABLE IF NOT EXISTS admin_push_login_challenges (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    auth_version integer NOT NULL,
    approval_token_hash text NOT NULL,
    polling_token_hash text NOT NULL,
    status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    responded_at timestamptz,
    consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS admin_push_login_challenges_expiry_idx
    ON admin_push_login_challenges (expires_at);
