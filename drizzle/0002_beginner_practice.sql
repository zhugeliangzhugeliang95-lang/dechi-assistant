CREATE TABLE beginner_practice (
  owner TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  track TEXT NOT NULL,
  node TEXT NOT NULL,
  step INTEGER NOT NULL DEFAULT 1,
  completions INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL,
  last_command TEXT,
  last_result TEXT,
  PRIMARY KEY (owner, track)
);
