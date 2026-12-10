-- Additive migration: run once after accounts.sql; never on production before QA.
ALTER TABLE hub_developers ADD COLUMN email TEXT;
ALTER TABLE hub_developers ADD COLUMN password_salt TEXT;
ALTER TABLE hub_developers ADD COLUMN password_hash TEXT;
ALTER TABLE hub_developers ADD COLUMN verified_at INTEGER;
ALTER TABLE hub_developers ADD COLUMN activation_hash TEXT;
ALTER TABLE hub_developers ADD COLUMN activation_expires INTEGER;
CREATE UNIQUE INDEX hub_developer_email ON hub_developers(email);
CREATE TABLE hub_auth_limits (
 bucket TEXT NOT NULL, period INTEGER NOT NULL, hits INTEGER NOT NULL,
 PRIMARY KEY(bucket,period)
);
CREATE TABLE hub_feedback (
 developer_id TEXT NOT NULL REFERENCES hub_developers(id),
 target TEXT NOT NULL,
 score INTEGER NOT NULL CHECK(typeof(score)='integer' AND score BETWEEN 1 AND 5),
 comment TEXT NOT NULL DEFAULT '' CHECK(length(comment)<=600),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 revision INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(developer_id,target)
);
CREATE INDEX hub_feedback_public ON hub_feedback(target,state,updated_at);
CREATE INDEX hub_feedback_queue ON hub_feedback(state,updated_at);
