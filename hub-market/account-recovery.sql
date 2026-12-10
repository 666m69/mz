-- Apply once, after verified-feedback.sql; additive only.
ALTER TABLE hub_developers ADD COLUMN reset_hash TEXT;
ALTER TABLE hub_developers ADD COLUMN reset_expires INTEGER;
ALTER TABLE hub_developers ADD COLUMN link_email TEXT;
ALTER TABLE hub_developers ADD COLUMN link_salt TEXT;
ALTER TABLE hub_developers ADD COLUMN link_password_hash TEXT;
ALTER TABLE hub_developers ADD COLUMN link_code_hash TEXT;
ALTER TABLE hub_developers ADD COLUMN link_expires INTEGER;
