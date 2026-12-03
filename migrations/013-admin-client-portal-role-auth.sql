ALTER TABLE admin_users
    ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;

ALTER TABLE admin_users
    ADD COLUMN IF NOT EXISTS email_verification_required boolean NOT NULL DEFAULT FALSE;

ALTER TABLE page_clients
    ADD COLUMN IF NOT EXISTS admin_user_id uuid UNIQUE
    REFERENCES admin_users(id) ON DELETE SET NULL;
