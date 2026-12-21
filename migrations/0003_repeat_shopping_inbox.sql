-- How a task repeats after it's done: 'daily', 'weekly', 'monthly' or NULL.
ALTER TABLE tasks ADD COLUMN repeat_rule TEXT;

-- Shared shopping list. done_at = already in the basket.
CREATE TABLE shopping (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER,
  archived_at INTEGER,
  deleted_at  INTEGER
);

-- Messages sent to the bot without a keyword, waiting for "where to add?".
CREATE TABLE inbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  text       TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
