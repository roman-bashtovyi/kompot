-- Spaces: one per couple. Every task, wish, idea and shopping item belongs to
-- a space, and the server only ever shows a person what is in their own space.
CREATE TABLE spaces (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Secret part of the partner's invite link; cleared once both people are in.
  invite_code TEXT    UNIQUE,
  created_by  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);

-- Who is in which space. A person is in one space at most (user_id is the key),
-- and a space holds two people at most (checked when someone joins).
CREATE TABLE members (
  user_id   INTEGER PRIMARY KEY,
  space_id  INTEGER NOT NULL REFERENCES spaces (id),
  joined_at INTEGER NOT NULL
);
CREATE INDEX members_by_space ON members (space_id);

-- One-time codes the admin hands out: only people with a code can start a space.
CREATE TABLE space_codes (
  code       TEXT    PRIMARY KEY,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  used_by    INTEGER,
  used_at    INTEGER
);

ALTER TABLE tasks ADD COLUMN space_id INTEGER REFERENCES spaces (id);
ALTER TABLE wishes ADD COLUMN space_id INTEGER REFERENCES spaces (id);
ALTER TABLE ideas ADD COLUMN space_id INTEGER REFERENCES spaces (id);
ALTER TABLE shopping ADD COLUMN space_id INTEGER REFERENCES spaces (id);
CREATE INDEX tasks_by_space ON tasks (space_id);
CREATE INDEX wishes_by_space ON wishes (space_id);
CREATE INDEX ideas_by_space ON ideas (space_id);
CREATE INDEX shopping_by_space ON shopping (space_id);

-- Until now the app had exactly two people (ALLOWED_USER_IDS), and only they
-- were ever saved to users. They become the first space, with all existing data.
INSERT INTO spaces (id, created_by, created_at)
SELECT 1, id, CAST(unixepoch('subsec') * 1000 AS INTEGER) FROM users ORDER BY id LIMIT 1;

INSERT INTO members (user_id, space_id, joined_at)
SELECT id, 1, CAST(unixepoch('subsec') * 1000 AS INTEGER) FROM users ORDER BY id LIMIT 2;

-- Only one of you has opened the app so far: keep a link for the other one.
UPDATE spaces SET invite_code = lower(hex(randomblob(12)))
WHERE id = 1 AND (SELECT COUNT(*) FROM members WHERE space_id = 1) < 2;

UPDATE tasks SET space_id = 1 WHERE EXISTS (SELECT 1 FROM spaces WHERE id = 1);
UPDATE wishes SET space_id = 1 WHERE EXISTS (SELECT 1 FROM spaces WHERE id = 1);
UPDATE ideas SET space_id = 1 WHERE EXISTS (SELECT 1 FROM spaces WHERE id = 1);
UPDATE shopping SET space_id = 1 WHERE EXISTS (SELECT 1 FROM spaces WHERE id = 1);
