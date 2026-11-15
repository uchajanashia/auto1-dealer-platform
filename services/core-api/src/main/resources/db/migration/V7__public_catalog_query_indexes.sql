-- Generated keys preserve the existing LOWER(...) exact-match semantics while allowing indexed lookups.
ALTER TABLE public_listing ADD COLUMN catalog_make_key VARCHAR(80) GENERATED ALWAYS AS (LOWER(make));
ALTER TABLE public_listing ADD COLUMN catalog_model_key VARCHAR(80) GENERATED ALWAYS AS (LOWER(model));
ALTER TABLE public_listing ADD COLUMN catalog_fuel_key VARCHAR(40) GENERATED ALWAYS AS (LOWER(fuel_type));
ALTER TABLE public_listing ADD COLUMN catalog_transmission_key VARCHAR(40) GENERATED ALWAYS AS (LOWER(transmission));
-- Null-last ordering is explicit in the index; price directions retain newest-first tie-breaks.
ALTER TABLE public_listing ADD COLUMN catalog_price_missing BOOLEAN GENERATED ALWAYS AS (price IS NULL);
ALTER TABLE public_listing ADD COLUMN catalog_year_missing BOOLEAN GENERATED ALWAYS AS (model_year IS NULL);
ALTER TABLE public_listing ADD COLUMN catalog_mileage_missing BOOLEAN GENERATED ALWAYS AS (mileage_km IS NULL);
CREATE INDEX listing_public_make_model_year ON public_listing(publication_state,catalog_make_key,catalog_model_key,model_year,created_at DESC,id DESC);
CREATE INDEX listing_public_make_fuel_trans ON public_listing(publication_state,catalog_make_key,catalog_fuel_key,catalog_transmission_key,created_at DESC,id DESC);
CREATE INDEX listing_public_price_asc ON public_listing(publication_state,currency,catalog_price_missing,price,created_at DESC,id DESC);
CREATE INDEX listing_public_price_desc ON public_listing(publication_state,currency,catalog_price_missing,price DESC,created_at DESC,id DESC);
CREATE INDEX listing_public_year_desc ON public_listing(publication_state,catalog_year_missing,model_year DESC,created_at DESC,id DESC);
CREATE INDEX listing_public_mileage_asc ON public_listing(publication_state,catalog_mileage_missing,mileage_km,created_at DESC,id DESC);
-- Fresh filter options previously read clustered rows and joined projections for every facet.
CREATE INDEX listing_public_make_model_options ON public_listing(publication_state,make,model);
CREATE INDEX listing_public_facet_options ON public_listing(publication_state,currency,fuel_type,transmission,location,drive_type,source_projection_id);
