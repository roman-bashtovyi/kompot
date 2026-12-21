-- A wish can have up to 10 photos (several colours of a gift, a long screenshot...).
-- images is a JSON array of links in display order; the first one is the cover.
-- An entry is a page's picture (https://...) or one of ours (/api/files/<key>).
ALTER TABLE wishes ADD COLUMN images TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(images) AND json_type(images) = 'array');

-- The single photo every wish had until now becomes its first one.
UPDATE wishes SET images = json_array(image_url) WHERE image_url IS NOT NULL AND image_url <> '';

-- image_url is no longer read or written. It stays for one release, so the
-- Worker that runs while this migration is applied keeps working; a later
-- migration drops it.
