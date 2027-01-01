CREATE TABLE IF NOT EXISTS scores (
  day     TEXT    NOT NULL,
  player  TEXT    NOT NULL,
  name    TEXT    NOT NULL,
  score   INTEGER NOT NULL,
  words   INTEGER NOT NULL,
  created INTEGER NOT NULL,
  sender  TEXT,               -- scrambled address, to limit flooding; cleared after two days
  PRIMARY KEY (day, player)
);
CREATE INDEX IF NOT EXISTS scores_by_day ON scores (day, score DESC, created);
-- The most found words. worker.js also makes these two tables itself.
CREATE TABLE IF NOT EXISTS finders (day TEXT NOT NULL, player TEXT NOT NULL, sender TEXT, PRIMARY KEY (day, player));
CREATE TABLE IF NOT EXISTS finds (day TEXT NOT NULL, word TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY (day, word)) WITHOUT ROWID;
-- Line Cook's all-time board, best game per name. worker.js also makes this table itself.
CREATE TABLE IF NOT EXISTS line_best (name_key TEXT PRIMARY KEY, name TEXT NOT NULL, player TEXT NOT NULL, score INTEGER NOT NULL, griddles INTEGER NOT NULL, words INTEGER NOT NULL, created INTEGER NOT NULL, day TEXT, sender TEXT);
