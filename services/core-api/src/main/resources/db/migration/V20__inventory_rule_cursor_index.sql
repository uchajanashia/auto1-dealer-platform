-- Preserve id-order batching while filtering active Manheim source rows in the index.
CREATE INDEX source_inventory_rule_cursor
    ON source_projection(source, id, source_state, excluded, inventory_year, search_make, search_model);
