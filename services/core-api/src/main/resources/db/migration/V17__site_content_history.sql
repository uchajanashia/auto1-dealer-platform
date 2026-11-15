ALTER TABLE site_content ADD COLUMN updated_by VARCHAR(100) NULL;

CREATE TABLE site_content_history (
 revision BIGINT PRIMARY KEY,
 values_json MEDIUMTEXT NOT NULL,
 actor VARCHAR(100) NULL,
 updated_at TIMESTAMP(6) NOT NULL,
 INDEX site_content_history_updated(updated_at,revision)
);

INSERT INTO site_content_history(revision,values_json,actor,updated_at)
SELECT revision,values_json,updated_by,updated_at FROM site_content WHERE id=1;
