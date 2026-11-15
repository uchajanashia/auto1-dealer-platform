-- Keep large source-inventory rule counts covered by a compact composite index.
-- The source_data JSON is intentionally not read for the match/eligibility counts.
CREATE INDEX source_inventory_rule_preview
    ON source_projection(source, source_state, excluded, inventory_year, search_make, search_model);
