ALTER TABLE manheim_control ADD COLUMN auth_expires_at TIMESTAMP(6) NULL;
ALTER TABLE manheim_control ADD COLUMN schedule_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE manheim_control ADD COLUMN interval_minutes INTEGER NOT NULL DEFAULT 15;
ALTER TABLE manheim_control ADD COLUMN next_run_at TIMESTAMP(6) NULL;
