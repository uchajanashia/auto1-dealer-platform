CREATE TABLE connector_cursor (source VARCHAR(32) PRIMARY KEY, last_sequence BIGINT NOT NULL DEFAULT 0);
INSERT INTO connector_cursor(source,last_sequence) VALUES ('manheim',0);
ALTER TABLE source_projection ADD COLUMN search_title VARCHAR(200) NOT NULL DEFAULT '';
ALTER TABLE source_projection ADD COLUMN search_make VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE source_projection ADD COLUMN search_model VARCHAR(80) NOT NULL DEFAULT '';
CREATE UNIQUE INDEX public_listing_source_unique ON public_listing(source_projection_id);
CREATE INDEX source_inventory_observed ON source_projection(source,observed_at,id);
