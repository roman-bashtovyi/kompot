-- "About me": sizes, favourite things and anything else a partner looks up when
-- choosing a present. A JSON list of {name, value}, each person's own, kept with
-- their other personal things on the members row.
ALTER TABLE members ADD COLUMN about TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(about) AND json_type(about) = 'array');
