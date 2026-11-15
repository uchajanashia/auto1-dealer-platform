-- Cover every source-search predicate and the page identity/order without loading normalized JSON.
-- LOWER/substring predicates can still scan this index; only the selected page loads full vehicles.
CREATE INDEX source_inventory_search_values ON source_projection(source,excluded,search_make,search_model,inventory_year,search_title,observed_at DESC,id DESC);
