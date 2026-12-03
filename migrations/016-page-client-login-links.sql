CREATE TABLE IF NOT EXISTS page_client_login_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL REFERENCES page_clients(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS page_client_login_links_client_created_idx
    ON page_client_login_links (client_id, created_at DESC);

UPDATE page_client_login_otps
SET consumed_at = NOW()
WHERE consumed_at IS NULL;
