-- Local development only: one space with the two fake people from .dev.vars.example.
--   npm run db:seed:local
INSERT OR IGNORE INTO users (id, first_name, updated_at) VALUES
  (111111111, 'Андрій', 0),
  (222222222, 'Марта', 0);
INSERT OR IGNORE INTO spaces (id, created_by, created_at) VALUES (1, 111111111, 0);
INSERT OR IGNORE INTO members (user_id, space_id, joined_at) VALUES
  (111111111, 1, 0),
  (222222222, 1, 1);
