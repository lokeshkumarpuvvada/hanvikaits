ALTER TABLE admin_user_invitations
    ALTER COLUMN token_hash DROP NOT NULL;

ALTER TABLE admin_user_invitations
    ADD COLUMN IF NOT EXISTS code_hash text,
    ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS admin_user_invitations_code_hash_idx
    ON admin_user_invitations (code_hash)
    WHERE code_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS admin_security_settings (
    singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    protected_super_admin_email text NOT NULL
);

CREATE OR REPLACE FUNCTION enforce_protected_super_admin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    protected_email text;
    super_admin_count integer;
    adding_super_admin boolean := TRUE;
BEGIN
    SELECT lower(protected_super_admin_email)
    INTO protected_email
    FROM admin_security_settings
    WHERE singleton = TRUE;

    IF protected_email IS NULL THEN
        RAISE EXCEPTION 'Protected Super Admin email is not configured.';
    END IF;

    IF TG_OP = 'DELETE' THEN
        IF lower(OLD.email) = protected_email OR OLD.role = 'super_admin' THEN
            RAISE EXCEPTION 'A Super Admin account cannot be removed.';
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        adding_super_admin := OLD.role IS DISTINCT FROM 'super_admin'
            AND NEW.role = 'super_admin';

        IF OLD.role = 'super_admin'
            AND (lower(NEW.email) <> lower(OLD.email)
                 OR NEW.role <> 'super_admin'
                 OR NOT NEW.active) THEN
            RAISE EXCEPTION 'A Super Admin account cannot be changed, demoted, or disabled.';
        END IF;
    END IF;

    IF lower(NEW.email) = protected_email
        AND (NEW.role <> 'super_admin' OR NOT NEW.active) THEN
        RAISE EXCEPTION 'The protected account must remain an active Super Admin.';
    END IF;

    IF NEW.role = 'super_admin' AND NOT NEW.active THEN
        RAISE EXCEPTION 'A Super Admin account must remain active.';
    END IF;

    IF NEW.role = 'super_admin' AND lower(NEW.email) <> protected_email THEN
        RAISE EXCEPTION 'Only the protected account can be a Super Admin.';
    END IF;

    IF NEW.role = 'super_admin' AND adding_super_admin THEN
        PERFORM pg_advisory_xact_lock(1836212594, 1);
        SELECT COUNT(*)::integer
        INTO super_admin_count
        FROM admin_users
        WHERE role = 'super_admin';

        IF super_admin_count >= 1 THEN
            RAISE EXCEPTION 'Only one protected Super Admin account is allowed.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS admin_users_protected_super_admin ON admin_users;
CREATE TRIGGER admin_users_protected_super_admin
    BEFORE INSERT OR UPDATE OR DELETE ON admin_users
    FOR EACH ROW
    EXECUTE FUNCTION enforce_protected_super_admin();

DROP INDEX IF EXISTS admin_users_single_super_admin_idx;
