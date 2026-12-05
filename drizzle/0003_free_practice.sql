CREATE TABLE free_practice (
  owner TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  scene TEXT NOT NULL,
  detail TEXT NOT NULL,
  turns INTEGER NOT NULL DEFAULT 0,
  recent TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '',
  ended INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL,
  last_command TEXT,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL
);
CREATE INDEX free_practice_expiry ON free_practice(expires);
