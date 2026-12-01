ALTER TABLE admin_users
    ADD COLUMN IF NOT EXISTS auth_version integer NOT NULL DEFAULT 0
    CHECK (auth_version >= 0);
