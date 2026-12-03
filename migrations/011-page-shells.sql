ALTER TABLE site_pages
    ADD COLUMN IF NOT EXISTS page_type text NOT NULL DEFAULT 'main'
    CHECK (page_type IN ('main', 'standalone'));

ALTER TABLE site_pages
    ADD COLUMN IF NOT EXISTS page_layout jsonb NOT NULL DEFAULT '{}'::jsonb;
