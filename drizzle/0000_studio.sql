CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  expires INTEGER NOT NULL,
  window_start INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE memories (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX memories_owner ON memories(owner, expires);
--> statement-breakpoint
CREATE TABLE dates (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  moment TEXT NOT NULL,
  place TEXT NOT NULL,
  review TEXT NOT NULL DEFAULT '',
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX dates_owner ON dates(owner, moment);
--> statement-breakpoint
CREATE INDEX sessions_expiry ON sessions(expires);
