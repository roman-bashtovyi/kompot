-- Uploaded pictures (wishlist screenshots), compressed on the phone before upload.
-- Kept in D1: free, and no payment method needed on Cloudflare.
CREATE TABLE files (
  key        TEXT    PRIMARY KEY,  -- random UUID, also the unguessable part of the URL
  mime       TEXT    NOT NULL,
  data       BLOB    NOT NULL,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- A photo sent to the bot, waiting for "where to add?".
ALTER TABLE inbox ADD COLUMN photo_file_id TEXT;

-- There are only two of you, so no "I'll buy this" mark.
ALTER TABLE wishes DROP COLUMN reserved_by;
