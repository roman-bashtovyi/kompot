-- archived_at: moved to the archive by hand (or "archive all done").
-- deleted_at: soft delete, so "Undo" works; rows are purged after 30 days.
ALTER TABLE tasks ADD COLUMN archived_at INTEGER;
ALTER TABLE tasks ADD COLUMN deleted_at INTEGER;
ALTER TABLE wishes ADD COLUMN archived_at INTEGER;
ALTER TABLE wishes ADD COLUMN deleted_at INTEGER;
ALTER TABLE ideas ADD COLUMN archived_at INTEGER;
ALTER TABLE ideas ADD COLUMN deleted_at INTEGER;
