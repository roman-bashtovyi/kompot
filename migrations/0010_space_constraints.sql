-- Make the space part of every row's identity: space_id becomes NOT NULL with a
-- foreign key, which SQLite can only add by rebuilding the table. Deleting a
-- space (the last person leaves) deletes everything in it.
-- Rows without a space were invisible to everyone and are dropped.

PRAGMA defer_foreign_keys = true;

CREATE TABLE tasks_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id    INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  title       TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  assignee_id INTEGER,
  due_date    TEXT,
  repeat_rule TEXT,
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER,
  done_by     INTEGER,
  archived_at INTEGER,
  deleted_at  INTEGER
);
INSERT INTO tasks_new (id, space_id, title, notes, assignee_id, due_date, repeat_rule, created_by, created_at, done_at, done_by, archived_at, deleted_at)
SELECT id, space_id, title, notes, assignee_id, due_date, repeat_rule, created_by, created_at, done_at, done_by, archived_at, deleted_at
FROM tasks WHERE space_id IS NOT NULL;
DROP TABLE tasks;
ALTER TABLE tasks_new RENAME TO tasks;
CREATE INDEX tasks_by_space ON tasks (space_id);

CREATE TABLE wishes_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id    INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  owner_id    INTEGER,
  title       TEXT    NOT NULL,
  url         TEXT,
  price       TEXT,
  image_url   TEXT,
  notes       TEXT    NOT NULL DEFAULT '',
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER,
  archived_at INTEGER,
  deleted_at  INTEGER
);
INSERT INTO wishes_new (id, space_id, owner_id, title, url, price, image_url, notes, created_by, created_at, done_at, archived_at, deleted_at)
SELECT id, space_id, owner_id, title, url, price, image_url, notes, created_by, created_at, done_at, archived_at, deleted_at
FROM wishes WHERE space_id IS NOT NULL;
DROP TABLE wishes;
ALTER TABLE wishes_new RENAME TO wishes;
CREATE INDEX wishes_by_space ON wishes (space_id);

CREATE TABLE ideas_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id    INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  title       TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  category    TEXT    NOT NULL DEFAULT 'other',
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER,
  archived_at INTEGER,
  deleted_at  INTEGER
);
INSERT INTO ideas_new (id, space_id, title, notes, category, created_by, created_at, done_at, archived_at, deleted_at)
SELECT id, space_id, title, notes, category, created_by, created_at, done_at, archived_at, deleted_at
FROM ideas WHERE space_id IS NOT NULL;
DROP TABLE ideas;
ALTER TABLE ideas_new RENAME TO ideas;
CREATE INDEX ideas_by_space ON ideas (space_id);

CREATE TABLE shopping_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id    INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  title       TEXT    NOT NULL,
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER,
  archived_at INTEGER,
  deleted_at  INTEGER
);
INSERT INTO shopping_new (id, space_id, title, created_by, created_at, done_at, archived_at, deleted_at)
SELECT id, space_id, title, created_by, created_at, done_at, archived_at, deleted_at
FROM shopping WHERE space_id IS NOT NULL;
DROP TABLE shopping;
ALTER TABLE shopping_new RENAME TO shopping;
CREATE INDEX shopping_by_space ON shopping (space_id);

-- Pictures belong to a space too, so they can only be shown to its members.
CREATE TABLE files_new (
  key        TEXT    PRIMARY KEY,
  space_id   INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  mime       TEXT    NOT NULL,
  data       BLOB    NOT NULL,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
INSERT INTO files_new (key, space_id, mime, data, created_by, created_at)
SELECT f.key, m.space_id, f.mime, f.data, f.created_by, f.created_at
FROM files f JOIN members m ON m.user_id = f.created_by;
DROP TABLE files;
ALTER TABLE files_new RENAME TO files;

-- Members go with their space as well.
CREATE TABLE members_new (
  user_id   INTEGER PRIMARY KEY,
  space_id  INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL
);
INSERT INTO members_new SELECT user_id, space_id, joined_at FROM members;
DROP TABLE members;
ALTER TABLE members_new RENAME TO members;
CREATE INDEX members_by_space ON members (space_id);
