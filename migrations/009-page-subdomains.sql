ALTER TABLE site_pages
    ADD COLUMN IF NOT EXISTS subdomain text;

CREATE UNIQUE INDEX IF NOT EXISTS site_pages_subdomain_unique_idx
    ON site_pages (subdomain)
    WHERE subdomain IS NOT NULL;
