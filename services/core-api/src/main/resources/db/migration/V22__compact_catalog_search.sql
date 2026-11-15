ALTER TABLE public_listing ADD COLUMN catalog_title_key VARCHAR(200) GENERATED ALWAYS AS (LOWER(title));
ALTER TABLE public_listing ADD COLUMN catalog_has_video BOOLEAN GENERATED ALWAYS AS (video_url IS NOT NULL AND video_url<>'');
-- Cover arbitrary combinations without reading descriptions, galleries or specifications.
CREATE INDEX listing_public_catalog_scan ON public_listing(
    publication_state,catalog_make_key,catalog_model_key,catalog_title_key,model_year,
    currency,price,mileage_km,catalog_fuel_key,catalog_transmission_key,location,drive_type,
    catalog_has_video,created_at
);
CREATE INDEX listing_public_source_options ON public_listing(publication_state,source_projection_id);
