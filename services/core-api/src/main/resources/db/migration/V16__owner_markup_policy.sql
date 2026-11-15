CREATE TABLE owner_markup_policy (
 id TINYINT UNSIGNED PRIMARY KEY,
 enabled BOOLEAN NOT NULL DEFAULT FALSE,
 markup_fixed DECIMAL(14,2) NOT NULL DEFAULT 0.00,
 markup_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
 fixed_currency CHAR(3) NULL,
 revision BIGINT NOT NULL DEFAULT 1,
 updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 CONSTRAINT owner_markup_policy_singleton CHECK (id = 1),
 CONSTRAINT owner_markup_policy_percent CHECK (markup_percent >= 0 AND markup_percent <= 100),
 CONSTRAINT owner_markup_policy_fixed CHECK (markup_fixed >= 0)
);

INSERT INTO owner_markup_policy(id, enabled, markup_fixed, markup_percent, fixed_currency)
VALUES (1, FALSE, 0.00, 0.00, NULL);
