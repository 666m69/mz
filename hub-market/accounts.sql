CREATE TABLE hub_developers (
  id TEXT PRIMARY KEY,
  credential_hash TEXT NOT NULL UNIQUE,
  session_hash TEXT UNIQUE,
  session_expires INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  sender_day TEXT NOT NULL
);
CREATE INDEX hub_developers_quota ON hub_developers(created_at,sender_day);
ALTER TABLE hub_submissions ADD COLUMN developer_id TEXT REFERENCES hub_developers(id);
ALTER TABLE hub_submissions ADD COLUMN project_id TEXT;
ALTER TABLE hub_submissions ADD COLUMN version_label TEXT;
CREATE UNIQUE INDEX hub_project_versions ON hub_submissions(developer_id,project_id,version_label);
CREATE TRIGGER hub_replace_listing AFTER UPDATE OF state ON hub_submissions
WHEN NEW.state='listed' AND NEW.project_id IS NOT NULL
BEGIN
  UPDATE hub_submissions SET state='accepted',listing_title='',listing_summary='',revision=revision+1
    WHERE id<>NEW.id AND developer_id=NEW.developer_id AND project_id=NEW.project_id AND state='listed';
END;
