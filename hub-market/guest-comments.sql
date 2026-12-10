-- Additive migration. Install in QA before enabling HUB_GUEST_COMMENTS.
CREATE TABLE IF NOT EXISTS hub_guest_comments (
 id TEXT PRIMARY KEY, target TEXT NOT NULL,
 display_name TEXT NOT NULL DEFAULT '' CHECK(length(display_name)<=60),
 comment TEXT NOT NULL CHECK(length(comment) BETWEEN 1 AND 600),
 consent_version TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 revision INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 reviewed_at INTEGER,
 reported_at INTEGER
);
CREATE INDEX IF NOT EXISTS hub_guest_public ON hub_guest_comments(target,state,created_at);
CREATE INDEX IF NOT EXISTS hub_guest_queue ON hub_guest_comments(state,created_at);
CREATE INDEX IF NOT EXISTS hub_guest_reported ON hub_guest_comments(reported_at) WHERE reported_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS hub_guest_limits (
 bucket TEXT PRIMARY KEY, period INTEGER NOT NULL, hits INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hub_guest_limits_period ON hub_guest_limits(period);
