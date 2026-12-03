CREATE TABLE IF NOT EXISTS uptime_targets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    url text NOT NULL UNIQUE,
    interval_minutes integer NOT NULL CHECK (interval_minutes BETWEEN 5 AND 1440),
    last_status text CHECK (last_status IN ('online', 'offline')),
    last_http_status integer CHECK (last_http_status BETWEEN 100 AND 599),
    last_response_ms integer CHECK (last_response_ms >= 0),
    last_checked_at timestamptz,
    created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS uptime_targets_due_idx
    ON uptime_targets (last_checked_at, created_at);
