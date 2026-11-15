CREATE TABLE transport_tariff (
 id CHAR(36) PRIMARY KEY,
 route VARCHAR(160) NOT NULL,
 route_key VARCHAR(160) NOT NULL,
 component VARCHAR(16) NOT NULL,
 amount DECIMAL(14,2) NOT NULL,
 currency CHAR(3) NOT NULL,
 source_note VARCHAR(500) NOT NULL DEFAULT '',
 active BOOLEAN NOT NULL DEFAULT TRUE,
 revision BIGINT NOT NULL DEFAULT 1,
 updated_by VARCHAR(100) NULL,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 CONSTRAINT transport_tariff_component CHECK (component IN ('INLAND','OCEAN')),
 CONSTRAINT transport_tariff_amount CHECK (amount >= 0),
 CONSTRAINT transport_tariff_currency CHECK (currency IN ('USD','EUR','GEL')),
 UNIQUE KEY transport_tariff_route_component(route_key,component),
 INDEX transport_tariff_active(active,route_key,component)
);
