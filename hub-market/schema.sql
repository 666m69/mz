CREATE TABLE IF NOT EXISTS hub_submissions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('demand','developer')),
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  contact TEXT NOT NULL,
  allow_listing INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  sender_day TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','listed','accepted','declined')),
  listing_title TEXT NOT NULL DEFAULT '',
  listing_summary TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS hub_submissions_time ON hub_submissions(created_at);
CREATE INDEX IF NOT EXISTS hub_submissions_sender ON hub_submissions(sender_day,created_at);
CREATE INDEX IF NOT EXISTS hub_submissions_list ON hub_submissions(kind,state,created_at);
