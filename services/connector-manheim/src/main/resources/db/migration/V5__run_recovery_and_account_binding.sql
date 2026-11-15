ALTER TABLE sync_run ADD COLUMN cancel_requested BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sync_run ADD COLUMN retry_of CHAR(36) NULL;
CREATE TABLE manheim_account_binding (
 account_scope VARCHAR(64) PRIMARY KEY,
 identity_hash CHAR(64) NOT NULL
);
