ALTER TABLE source_projection ADD COLUMN excluded BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE source_projection ADD COLUMN management_revision BIGINT NOT NULL DEFAULT 1;
ALTER TABLE source_projection ADD COLUMN inventory_year INTEGER NULL;
CREATE INDEX source_inventory_filters ON source_projection(source,excluded,inventory_year,id);
CREATE TABLE inventory_rule (
 id CHAR(36) PRIMARY KEY,
 name VARCHAR(120) NOT NULL,
 enabled BOOLEAN NOT NULL DEFAULT FALSE,
 deleted BOOLEAN NOT NULL DEFAULT FALSE,
 make VARCHAR(80) NOT NULL DEFAULT '',
 model VARCHAR(80) NOT NULL DEFAULT '',
 year_min INTEGER NULL,
 year_max INTEGER NULL,
 action VARCHAR(24) NOT NULL DEFAULT 'INVENTORY',
 revision BIGINT NOT NULL DEFAULT 1,
 cursor_id VARCHAR(200) NOT NULL DEFAULT '',
 published_count BIGINT NOT NULL DEFAULT 0,
 last_evaluated_at TIMESTAMP(6) NULL,
 created_by VARCHAR(100) NOT NULL,
 updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
);
