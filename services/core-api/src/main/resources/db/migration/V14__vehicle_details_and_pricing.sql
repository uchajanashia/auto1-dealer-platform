ALTER TABLE public_listing ADD COLUMN specifications_json TEXT NULL;
ALTER TABLE public_listing ADD COLUMN pricing_json TEXT NULL;
ALTER TABLE public_listing ADD COLUMN price_type VARCHAR(24) NOT NULL DEFAULT 'UNKNOWN';
