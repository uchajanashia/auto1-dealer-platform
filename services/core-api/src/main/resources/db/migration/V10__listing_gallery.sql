ALTER TABLE public_listing ADD COLUMN image_urls JSON NULL;
CREATE TABLE media_asset (
 id CHAR(36) PRIMARY KEY,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
);
CREATE TABLE listing_media (
 listing_id CHAR(36) NOT NULL,
 media_id CHAR(36) NOT NULL,
 PRIMARY KEY(listing_id,media_id),
 FOREIGN KEY(listing_id) REFERENCES public_listing(id) ON DELETE CASCADE,
 FOREIGN KEY(media_id) REFERENCES media_asset(id),
 INDEX media_listing(media_id,listing_id)
);
