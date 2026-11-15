CREATE TABLE behavioral_event (
 event_id CHAR(36) PRIMARY KEY, event_type VARCHAR(40) NOT NULL,
 occurred_at TIMESTAMP(6) NOT NULL, received_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 session_reference VARCHAR(64) NULL, listing_reference VARCHAR(200) NULL,
 consent_state VARCHAR(24) NOT NULL, attributes JSON NOT NULL,
 KEY event_time (occurred_at, event_type)
);
CREATE TABLE event_inbox (event_id CHAR(36) PRIMARY KEY, processed_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6));
