ALTER TABLE admin_users
    ADD COLUMN IF NOT EXISTS totp_secret_encrypted text,
    ADD COLUMN IF NOT EXISTS totp_enabled_at timestamptz,
    ADD COLUMN IF NOT EXISTS totp_last_used_step bigint NOT NULL DEFAULT -1;

CREATE TABLE IF NOT EXISTS admin_totp_recovery_codes (
    id bigserial PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    code_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    consumed_at timestamptz,
    UNIQUE (user_id, code_hash)
);

CREATE INDEX IF NOT EXISTS admin_totp_recovery_codes_available_idx
    ON admin_totp_recovery_codes (user_id, code_hash)
    WHERE consumed_at IS NULL;
