CREATE TABLE source_projection (
 id VARCHAR(200) PRIMARY KEY, source VARCHAR(32) NOT NULL, account_scope VARCHAR(64) NOT NULL,
 external_listing_id VARCHAR(100) NOT NULL, revision BIGINT NOT NULL,
 source_state VARCHAR(24) NOT NULL, source_data JSON NOT NULL,
 observed_at TIMESTAMP(6) NOT NULL,
 UNIQUE KEY source_identity (source, account_scope, external_listing_id)
);
CREATE TABLE public_listing (
 id CHAR(36) PRIMARY KEY, source_projection_id VARCHAR(200) NULL,
 publication_state VARCHAR(24) NOT NULL DEFAULT 'DRAFT', suppressed BOOLEAN NOT NULL DEFAULT FALSE,
 dealer_overrides JSON NULL, revision BIGINT NOT NULL DEFAULT 1,
 FOREIGN KEY (source_projection_id) REFERENCES source_projection(id)
);
CREATE TABLE event_inbox (event_id CHAR(36) PRIMARY KEY, processed_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6));
CREATE TABLE event_outbox (event_id CHAR(36) PRIMARY KEY, payload JSON NOT NULL, created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), published_at TIMESTAMP(6) NULL);
