ALTER TABLE admin_push_subscriptions
    ADD COLUMN IF NOT EXISTS registered_ip text,
    ADD COLUMN IF NOT EXISTS registered_user_agent text,
    ADD COLUMN IF NOT EXISTS last_approved_at timestamptz,
    ADD COLUMN IF NOT EXISTS last_approved_ip text,
    ADD COLUMN IF NOT EXISTS last_approved_user_agent text;
