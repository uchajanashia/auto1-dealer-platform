-- Source identity and the public source link are immutable in application write paths.
-- Snapshot the authoritative source name so public discovery never joins wide source rows.
ALTER TABLE public_listing ADD COLUMN catalog_source VARCHAR(32) NOT NULL DEFAULT 'manual';
UPDATE public_listing p SET catalog_source=(SELECT s.source FROM source_projection s WHERE s.id=p.source_projection_id)
    WHERE p.source_projection_id IS NOT NULL;
ALTER TABLE public_listing ADD CONSTRAINT listing_catalog_source_link CHECK (
    (source_projection_id IS NULL AND catalog_source='manual') OR
    (source_projection_id IS NOT NULL AND catalog_source<>'manual')
);
DROP INDEX listing_public_catalog_scan ON public_listing;
CREATE INDEX listing_public_catalog_scan ON public_listing(
    publication_state,catalog_source,catalog_make_key,catalog_model_key,catalog_title_key,model_year,
    currency,price,mileage_km,catalog_fuel_key,catalog_transmission_key,location,drive_type,
    catalog_has_video,created_at
);
CREATE INDEX listing_public_source_classification ON public_listing(publication_state,catalog_source,created_at DESC,id DESC);
