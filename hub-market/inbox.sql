CREATE TABLE hub_messages (
 id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES hub_developers(id),
 direction TEXT NOT NULL CHECK(direction IN ('member','owner')),
 subject TEXT NOT NULL CHECK(length(subject) BETWEEN 3 AND 100),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 created_at INTEGER NOT NULL,
 read_at INTEGER, member_archived INTEGER NOT NULL DEFAULT 0 CHECK(member_archived IN (0,1)),
 owner_archived INTEGER NOT NULL DEFAULT 0 CHECK(owner_archived IN (0,1))
);
CREATE INDEX hub_messages_account ON hub_messages(account_id,member_archived,created_at);
CREATE INDEX hub_messages_owner ON hub_messages(owner_archived,created_at);
CREATE INDEX hub_messages_quota ON hub_messages(direction,created_at,account_id);
CREATE TABLE hub_owner_audit (
 id INTEGER PRIMARY KEY, action TEXT NOT NULL, target_id TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TRIGGER hub_message_owner_audit AFTER INSERT ON hub_messages WHEN NEW.direction='owner'
BEGIN INSERT INTO hub_owner_audit(action,target_id,created_at) VALUES('message.send',NEW.id,NEW.created_at); END;
