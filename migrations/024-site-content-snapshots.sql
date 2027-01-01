CREATE TABLE IF NOT EXISTS site_content_snapshots (
    id bigserial PRIMARY KEY,
    payload jsonb NOT NULL,
    updated_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION snapshot_site_content()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
        INSERT INTO site_content_snapshots (payload, updated_by)
        VALUES (OLD.payload, OLD.updated_by);

        DELETE FROM site_content_snapshots
        WHERE id NOT IN (
            SELECT id
            FROM site_content_snapshots
            ORDER BY created_at DESC, id DESC
            LIMIT 100
        );
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS site_content_snapshot_trigger ON site_content;
CREATE TRIGGER site_content_snapshot_trigger
    BEFORE UPDATE OR DELETE ON site_content
    FOR EACH ROW
    EXECUTE FUNCTION snapshot_site_content();
