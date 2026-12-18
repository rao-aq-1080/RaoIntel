-- RAOINTEL SENTINEL persisted deterministic business anomaly alerts.

CREATE TABLE IF NOT EXISTS sentinel_alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    alert_key TEXT UNIQUE NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
    metric TEXT NOT NULL,
    observed_value NUMERIC(18, 2) NOT NULL,
    baseline_value NUMERIC(18, 2) NOT NULL,
    explanation TEXT NOT NULL,
    evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
    recommended_action TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
    first_detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sentinel_alerts_status
    ON sentinel_alerts(status, last_detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_sentinel_alerts_severity
    ON sentinel_alerts(severity, last_detected_at DESC);
