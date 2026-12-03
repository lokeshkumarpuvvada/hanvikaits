CREATE TABLE IF NOT EXISTS page_clients (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    active boolean NOT NULL DEFAULT TRUE,
    auth_version integer NOT NULL DEFAULT 0 CHECK (auth_version >= 0),
    created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS page_client_login_otps (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL REFERENCES page_clients(id) ON DELETE CASCADE,
    code_hash text NOT NULL,
    attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
    created_at timestamptz NOT NULL DEFAULT NOW(),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS page_client_login_otps_client_created_idx
    ON page_client_login_otps (client_id, created_at DESC);

CREATE TABLE IF NOT EXISTS page_client_access (
    client_id uuid NOT NULL REFERENCES page_clients(id) ON DELETE CASCADE,
    page_id uuid NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
    edit_content boolean NOT NULL DEFAULT FALSE,
    edit_layout boolean NOT NULL DEFAULT FALSE,
    edit_identity boolean NOT NULL DEFAULT FALSE,
    granted_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    PRIMARY KEY (client_id, page_id),
    CHECK (edit_content OR edit_layout OR edit_identity)
);

CREATE INDEX IF NOT EXISTS page_client_access_page_idx
    ON page_client_access (page_id, client_id);

CREATE TABLE IF NOT EXISTS page_client_edits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL REFERENCES page_clients(id) ON DELETE CASCADE,
    page_id uuid NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
    submitted_page jsonb NOT NULL,
    base_updated_at timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    submitted_at timestamptz NOT NULL DEFAULT NOW(),
    reviewed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS page_client_edits_one_pending_idx
    ON page_client_edits (client_id, page_id)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS page_client_edits_pending_idx
    ON page_client_edits (submitted_at ASC)
    WHERE status = 'pending';
