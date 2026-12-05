ALTER TABLE memories ADD COLUMN kind TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'quote'));
CREATE UNIQUE INDEX one_saved_quote ON memories(owner, body) WHERE kind = 'quote';
