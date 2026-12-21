-- Telegram users who opened the app. id is the Telegram user id.
CREATE TABLE users (
  id         INTEGER PRIMARY KEY,
  first_name TEXT    NOT NULL,
  username   TEXT,
  photo_url  TEXT,
  updated_at INTEGER NOT NULL
);

-- assignee_id NULL = shared task.
CREATE TABLE tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  assignee_id INTEGER,
  due_date    TEXT,
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER,
  done_by     INTEGER
);

-- owner_id NULL = shared wishlist. done_at = received.
CREATE TABLE wishes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id    INTEGER,
  title       TEXT    NOT NULL,
  url         TEXT,
  price       TEXT,
  image_url   TEXT,
  notes       TEXT    NOT NULL DEFAULT '',
  reserved_by INTEGER,
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER
);

CREATE TABLE ideas (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL,
  notes      TEXT    NOT NULL DEFAULT '',
  category   TEXT    NOT NULL DEFAULT 'other',
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  done_at    INTEGER
);
