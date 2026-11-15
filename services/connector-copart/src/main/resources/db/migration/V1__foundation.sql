CREATE TABLE source_listing (
 id VARCHAR(200) PRIMARY KEY, account_scope VARCHAR(64) NOT NULL,
 external_listing_id VARCHAR(100) NOT NULL, revision BIGINT NOT NULL,
 source_state VARCHAR(24) NOT NULL, normalized_data JSON NOT NULL,
 observed_at TIMESTAMP(6) NOT NULL,
 UNIQUE KEY source_identity (account_scope, external_listing_id)
);
CREATE TABLE sync_run (
 id CHAR(36) PRIMARY KEY, account_scope VARCHAR(64) NOT NULL, scope_version BIGINT NOT NULL,
 state VARCHAR(32) NOT NULL, checkpoint JSON NULL, complete_snapshot BOOLEAN NOT NULL DEFAULT FALSE,
 started_at TIMESTAMP(6) NOT NULL, completed_at TIMESTAMP(6) NULL
);
CREATE TABLE event_outbox (event_id CHAR(36) PRIMARY KEY, payload JSON NOT NULL, created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), published_at TIMESTAMP(6) NULL);
CREATE TABLE command_inbox (command_id CHAR(36) PRIMARY KEY, processed_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6));
