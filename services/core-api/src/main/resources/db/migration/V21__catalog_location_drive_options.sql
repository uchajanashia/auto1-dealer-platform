-- Independent large facets must not enumerate every combination of the preceding facets.
CREATE INDEX listing_public_location_options ON public_listing(publication_state,location);
CREATE INDEX listing_public_drive_options ON public_listing(publication_state,drive_type);
