CREATE TABLE customer_enquiry (
 id CHAR(36) PRIMARY KEY,
 request_key CHAR(36) NOT NULL UNIQUE,
 request_fingerprint CHAR(64) NOT NULL,
 customer_name VARCHAR(100) NOT NULL,
 phone VARCHAR(24) NOT NULL,
 message TEXT NOT NULL,
 listing_id CHAR(36) NULL,
 listing_title VARCHAR(200) NULL,
 status VARCHAR(16) NOT NULL DEFAULT 'NEW',
 internal_note TEXT NOT NULL,
 revision BIGINT NOT NULL DEFAULT 1,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 FOREIGN KEY(listing_id) REFERENCES public_listing(id) ON DELETE SET NULL,
 INDEX enquiry_created(created_at,id),
 INDEX enquiry_status_created(status,created_at,id)
);
