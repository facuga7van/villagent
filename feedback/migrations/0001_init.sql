-- Feedback items. ip_hash is SHA-256(IP_SALT | ip), truncated: the raw IP is never stored.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bug', 'idea', 'other')),
  source TEXT NOT NULL CHECK (source IN ('app', 'landing')),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 4000),
  email TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL
);
CREATE INDEX feedback_ts ON feedback(ts);

-- Accepted posts per IP hash, for the rate limit. Rows older than a day are deleted on each post.
CREATE TABLE hit (ip_hash TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX hit_ip_ts ON hit(ip_hash, ts);
