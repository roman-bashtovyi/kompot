-- A message that is only a keyword ("ідея"), e.g. a comment sent with a forward,
-- sets where the next message goes. prompt_id is the bot's hint to update.
ALTER TABLE inbox ADD COLUMN target TEXT;
ALTER TABLE inbox ADD COLUMN prompt_id INTEGER;
