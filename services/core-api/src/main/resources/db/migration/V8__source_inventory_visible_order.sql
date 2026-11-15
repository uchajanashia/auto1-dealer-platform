-- Default admin view selects non-excluded inventory in newest observation order.
-- Keep the order alongside visibility so paging need not sort every normalized vehicle payload.
CREATE INDEX source_inventory_visible_observed ON source_projection(source,excluded,observed_at DESC,id DESC);
-- Make/model options must not scan and sort the full JSON-bearing inventory table.
CREATE INDEX source_inventory_make_model_options ON source_projection(source,search_make,search_model);
