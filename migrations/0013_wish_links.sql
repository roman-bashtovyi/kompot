-- A wish can have several links (the same thing in other shops, other variants).
-- links is a JSON array in the order they were added.
ALTER TABLE wishes ADD COLUMN links TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(links) AND json_type(links) = 'array');

-- The single link every wish had until now becomes its first one.
UPDATE wishes SET links = json_array(url) WHERE url IS NOT NULL AND url <> '';

-- url is no longer read or written. It stays for one release, so the Worker
-- that runs while this migration is applied keeps working; a later migration
-- drops it.
