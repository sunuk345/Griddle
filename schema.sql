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
