-- One counter per collection, bumped on every change. The app polls these
-- tiny numbers and reloads only the list that changed.
CREATE TABLE versions (
  name    TEXT    PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0
);
INSERT INTO versions (name) VALUES ('tasks'), ('wishes'), ('ideas'), ('shopping');
