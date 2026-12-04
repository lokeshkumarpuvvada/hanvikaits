CREATE TABLE IF NOT EXISTS page_files (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id uuid NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{16}$'),
    original_name text NOT NULL CHECK (char_length(original_name) BETWEEN 1 AND 255),
    storage_key text NOT NULL UNIQUE CHECK (
        storage_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    ),
    content_type text NOT NULL DEFAULT 'application/octet-stream',
    size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 0 AND 26214400),
    uploaded_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS page_files_page_created_idx
    ON page_files (page_id, created_at DESC);

UPDATE admin_roles
SET permissions = array_append(permissions, 'pages.files.manage'),
    updated_at = NOW()
WHERE name = 'super_admin'
  AND NOT ('pages.files.manage' = ANY(permissions));