-- Preserve notification IDs and assign deliveries to their event owner.
CREATE TABLE user_notify_binding_scoped (
 user_id INTEGER NOT NULL DEFAULT 1, channel TEXT NOT NULL CHECK(channel IN ('email','qq')),
 address TEXT NOT NULL DEFAULT '', verify_code TEXT NOT NULL DEFAULT '',
 verified_at INTEGER, created_at INTEGER NOT NULL, group_id TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(user_id,channel), UNIQUE(channel,address,group_id)
);
CREATE TABLE notify_challenge_scoped (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, channel TEXT NOT NULL,
 address TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE, group_id TEXT NOT NULL DEFAULT '',
 expires_at INTEGER NOT NULL, used_at INTEGER, revoked_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
CREATE TABLE notify_attempt_limit_scoped (
 user_id INTEGER NOT NULL DEFAULT 1,
 actor TEXT NOT NULL, window INTEGER NOT NULL, attempts INTEGER NOT NULL,
 PRIMARY KEY(user_id,actor)
);
CREATE TABLE notify_event_scoped (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, day TEXT NOT NULL,
 level TEXT NOT NULL, category TEXT NOT NULL, site_id INTEGER NOT NULL DEFAULT 0,
 payload TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL, quota_day TEXT NOT NULL,
 UNIQUE(user_id,day,level,category,site_id)
);
CREATE TABLE notify_delivery_scoped (
 user_id INTEGER NOT NULL DEFAULT 1,
 id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES notify_event_scoped(id),
 channel TEXT NOT NULL, address TEXT NOT NULL, group_id TEXT NOT NULL DEFAULT '',
 binding_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT '',
 reply_id TEXT NOT NULL DEFAULT '', reply_seq INTEGER NOT NULL DEFAULT 0,
 UNIQUE(event_id,channel)
);
CREATE TABLE notify_qq_reply_scoped (
 user_id INTEGER NOT NULL DEFAULT 1,
 address TEXT NOT NULL, group_id TEXT NOT NULL, msg_id TEXT NOT NULL,
 expires_at INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,address,group_id)
);

INSERT INTO user_notify_binding_scoped(user_id,channel,address,verify_code,verified_at,created_at,group_id)
 SELECT user_id,channel,address,verify_code,verified_at,created_at,group_id FROM user_notify_binding;
INSERT INTO notify_challenge_scoped(id,user_id,channel,address,code_hash,group_id,expires_at,used_at,revoked_at,attempts,created_at)
 SELECT id,user_id,channel,address,code_hash,group_id,expires_at,used_at,revoked_at,attempts,created_at FROM notify_challenge;
-- Issuance keys previously embedded the user ID. Verification actors had no
-- owner; retain them for user 1 and preserve the system-wide guard under ID 0.
INSERT INTO notify_attempt_limit_scoped(user_id,actor,window,attempts)
 SELECT CASE WHEN actor GLOB 'issue:[0-9]*:*' THEN CAST(substr(actor,7,instr(substr(actor,7),':')-1) AS INTEGER)
             WHEN actor='verify:global' THEN 0 ELSE 1 END,
        CASE WHEN actor GLOB 'issue:[0-9]*:*' THEN 'issue:' || substr(substr(actor,7),instr(substr(actor,7),':')+1)
             ELSE actor END,window,attempts FROM notify_attempt_limit;
INSERT INTO notify_event_scoped(id,user_id,day,level,category,site_id,payload,status,reason,created_at,quota_day)
 SELECT id,user_id,day,level,category,site_id,payload,status,reason,created_at,quota_day FROM notify_event;
INSERT INTO notify_delivery_scoped(user_id,id,event_id,channel,address,group_id,binding_at,status,attempts,next_attempt,reason,reply_id,reply_seq)
 SELECT e.user_id,d.id,d.event_id,d.channel,d.address,d.group_id,d.binding_at,d.status,d.attempts,d.next_attempt,d.reason,d.reply_id,d.reply_seq
 FROM notify_delivery d JOIN notify_event e ON e.id=d.event_id;
INSERT INTO notify_qq_reply_scoped(user_id,address,group_id,msg_id,expires_at,seq)
 SELECT COALESCE((SELECT user_id FROM user_notify_binding b WHERE b.channel='qq' AND b.address=r.address AND b.group_id=r.group_id),1),r.address,r.group_id,r.msg_id,r.expires_at,r.seq FROM notify_qq_reply r;

DROP TABLE notify_delivery;
DROP TABLE notify_event;
DROP TABLE user_notify_binding;
DROP TABLE notify_challenge;
DROP TABLE notify_attempt_limit;
DROP TABLE notify_qq_reply;

ALTER TABLE user_notify_binding_scoped RENAME TO user_notify_binding;
ALTER TABLE notify_challenge_scoped RENAME TO notify_challenge;
ALTER TABLE notify_attempt_limit_scoped RENAME TO notify_attempt_limit;
ALTER TABLE notify_event_scoped RENAME TO notify_event;
ALTER TABLE notify_delivery_scoped RENAME TO notify_delivery;
ALTER TABLE notify_qq_reply_scoped RENAME TO notify_qq_reply;

CREATE INDEX idx_notify_quota ON notify_event(user_id,quota_day,status);
-- The scheduler scans all users, so retain the global due-delivery index.
CREATE INDEX idx_notify_pending ON notify_delivery(status,next_attempt);
CREATE INDEX idx_notify_pending_user ON notify_delivery(user_id,status,next_attempt);
CREATE INDEX idx_notify_challenge_user ON notify_challenge(user_id,channel,expires_at);
