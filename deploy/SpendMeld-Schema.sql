-- SpendMeld • empty PostgreSQL schema. Run once as the schema owner in a new database.
BEGIN;
SET LOCAL search_path TO public;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE TABLE migrations(name text PRIMARY KEY,digest text NOT NULL);

-- 001_ledger.sql
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  digest text PRIMARY KEY,
  uid uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
CREATE INDEX ON sessions(uid);
CREATE INDEX ON sessions(expires);
CREATE TABLE limits (
  key text PRIMARY KEY, hits int NOT NULL, expires timestamptz NOT NULL
);
CREATE INDEX ON limits(expires);

CREATE TABLE circles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES users,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE members (
  gid uuid REFERENCES circles, uid uuid REFERENCES users,
  joined timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(gid,uid)
);
CREATE INDEX ON members(uid,gid);
CREATE TABLE invites (
  digest text PRIMARY KEY, gid uuid UNIQUE NOT NULL REFERENCES circles,
  expires timestamptz NOT NULL
);
CREATE TABLE budgets (
  uid uuid REFERENCES users, month date, category text,
  amount bigint NOT NULL CHECK(amount>0),
  PRIMARY KEY(uid,month,category)
);
CREATE TABLE entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  payer uuid NOT NULL REFERENCES users,
  gid uuid REFERENCES circles,
  title text NOT NULL,
  category text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('expense','income','settlement')),
  amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 99999999999),
  day date NOT NULL,
  method text NOT NULL CHECK(method IN ('equal','exact','percent','shares')),
  state text NOT NULL DEFAULT 'posted' CHECK(state IN ('posted','pending','rejected','void')),
  created_at timestamptz NOT NULL DEFAULT now(),
  changed_at timestamptz,
  UNIQUE(payer,request_id),
  UNIQUE(id,gid),
  FOREIGN KEY(gid,payer) REFERENCES members(gid,uid),
  CHECK(kind <> 'income' OR gid IS NULL),
  CHECK(kind <> 'settlement' OR gid IS NOT NULL),
  CHECK(kind = 'settlement' OR state IN ('posted','void'))
);
CREATE INDEX ON entries(payer,day DESC);
CREATE INDEX ON entries(gid,created_at DESC) WHERE gid IS NOT NULL;
CREATE TABLE parts (
  entry_id uuid REFERENCES entries,
  gid uuid NOT NULL,
  uid uuid NOT NULL,
  amount bigint NOT NULL CHECK(amount>=0),
  PRIMARY KEY(entry_id,uid),
  FOREIGN KEY(entry_id,gid) REFERENCES entries(id,gid),
  FOREIGN KEY(gid,uid) REFERENCES members(gid,uid)
);
CREATE INDEX ON parts(uid,entry_id);
CREATE INDEX ON parts(gid,uid);
-- Every shared row must balance at commit, including during multi-row inserts.
CREATE FUNCTION check_total() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME='entries' THEN target:=NEW.id;
  ELSE target:=NEW.entry_id; END IF;
  IF EXISTS(SELECT 1 FROM entries e WHERE e.id=target AND e.gid IS NOT NULL
    AND e.amount <> coalesce((SELECT sum(amount) FROM parts WHERE entry_id=target),0))
    THEN RAISE EXCEPTION 'Unbalanced entry'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER balanced AFTER INSERT ON entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_total();
CREATE CONSTRAINT TRIGGER balanced AFTER INSERT ON parts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_total();

CREATE VIEW balances AS
  SELECT m.gid,m.uid,coalesce(sum(d.delta),0) AS net FROM members m
  LEFT JOIN (
    SELECT gid,payer AS uid,amount AS delta FROM entries WHERE gid IS NOT NULL AND state='posted'
    UNION ALL
    SELECT p.gid,p.uid,-p.amount FROM parts p JOIN entries e ON e.id=p.entry_id WHERE e.state='posted'
  ) d ON d.gid=m.gid AND d.uid=m.uid GROUP BY m.gid,m.uid;
CREATE VIEW personal AS
  SELECT payer AS uid,id,day,kind,category,title,amount,gid,created_at FROM entries
    WHERE gid IS NULL AND state='posted'
  UNION ALL
  SELECT p.uid,e.id,e.day,e.kind,e.category,e.title,p.amount,e.gid,e.created_at
    FROM parts p JOIN entries e ON e.id=p.entry_id
    WHERE e.state='posted' AND e.kind='expense' AND p.amount>0;

INSERT INTO migrations VALUES('001_ledger.sql','f6fca1a1a74c861984397f382b484acc1aef3da765e5e52ed903367e958d9fc5');

-- 002_account_removal.sql
ALTER TABLE users ADD COLUMN removed boolean NOT NULL DEFAULT false;
-- Keep a non-login placeholder for historical foreign keys on shared bills.
CREATE FUNCTION erase_account(account uuid, session_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM sessions WHERE uid=account AND digest=session_key AND expires>now())
 THEN RAISE EXCEPTION 'Expired session'; END IF;
 DELETE FROM sessions WHERE uid=account;
 DELETE FROM budgets WHERE uid=account;
 DELETE FROM entries WHERE payer=account AND gid IS NULL;
 DELETE FROM invites WHERE gid IN (SELECT id FROM circles WHERE owner=account);
 UPDATE entries SET state='rejected',changed_at=now()
 WHERE state='pending' AND (payer=account OR id IN (SELECT entry_id FROM parts WHERE uid=account));
 UPDATE entries SET title='Former member entry',request_id=gen_random_uuid() WHERE payer=account;
 UPDATE users SET removed=true,email='removed:'||id::text,hash='',name='Former member' WHERE id=account;
 UPDATE circles c SET name='Shared group',owner=coalesce(
 (SELECT m.uid FROM members m JOIN users u ON u.id=m.uid WHERE m.gid=c.id AND NOT u.removed
 ORDER BY m.joined,m.uid LIMIT 1),account) WHERE owner=account;
 IF NOT EXISTS(SELECT 1 FROM members WHERE uid=account) THEN DELETE FROM users WHERE id=account; END IF;
END $$;
REVOKE ALL ON FUNCTION erase_account(uuid,text) FROM PUBLIC;

INSERT INTO migrations VALUES('002_account_removal.sql','ed6f1207d6004c656646b404848ffbcafdf3aa484c49ae1caf05c77fbfe6e3e7');

-- 003_monthly.sql
CREATE TABLE schedules (
  source uuid PRIMARY KEY REFERENCES entries ON DELETE CASCADE,
  due date NOT NULL
);
CREATE INDEX ON schedules(due);

INSERT INTO migrations VALUES('003_monthly.sql','c4f9f6671ceae3a59684d0060e726d64e2ca21178e1519e4381774456c163615');

-- 004_accounts.sql
CREATE TABLE wallets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 uid uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 name text NOT NULL, kind text NOT NULL CHECK(kind IN ('Bank','Cash','Card','Savings','Other')),
 opening bigint NOT NULL CHECK(abs(opening)<=99999999999),
 UNIQUE(uid,id), UNIQUE(uid,name)
);
ALTER TABLE entries ADD COLUMN wallet uuid, ADD COLUMN tags text NOT NULL DEFAULT '',
 ADD COLUMN note text NOT NULL DEFAULT '', ADD COLUMN subcategory text NOT NULL DEFAULT '',
 ADD FOREIGN KEY(payer,wallet) REFERENCES wallets(uid,id),
 ADD CHECK(gid IS NULL OR (wallet IS NULL AND tags='' AND note='' AND subcategory=''));
CREATE INDEX ON entries(wallet) WHERE wallet IS NOT NULL;
CREATE TABLE transfers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), uid uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 request_id uuid NOT NULL, UNIQUE(uid,request_id),
 src uuid NOT NULL, dst uuid NOT NULL, day date NOT NULL,
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 99999999999), CHECK(src<>dst),
 FOREIGN KEY(uid,src) REFERENCES wallets(uid,id) ON DELETE CASCADE,
 FOREIGN KEY(uid,dst) REFERENCES wallets(uid,id) ON DELETE CASCADE
);
CREATE INDEX ON transfers(uid,day);
CREATE TABLE templates (
 uid uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 source uuid NOT NULL REFERENCES entries ON DELETE CASCADE,
 PRIMARY KEY(uid,source)
);
CREATE FUNCTION clear_private_accounts() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.removed THEN DELETE FROM wallets WHERE uid=NEW.id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_private_accounts AFTER UPDATE OF removed ON users FOR EACH ROW EXECUTE FUNCTION clear_private_accounts();

INSERT INTO migrations VALUES('004_accounts.sql','cb30328f99e18b872318f058399b9756ead571318bd8b63e32b35b9fb97af47a');

-- 005_connected.sql
CREATE DOMAIN currency_code AS text CHECK (VALUE ~ '^[A-Z]{3}$');
ALTER TABLE circles ADD currency currency_code NOT NULL DEFAULT 'INR', ADD archived boolean NOT NULL DEFAULT false, ADD UNIQUE (id,currency);
ALTER TABLE wallets ADD currency currency_code NOT NULL DEFAULT 'INR', DROP CONSTRAINT wallets_uid_name_key, ADD UNIQUE(uid,currency,name), ADD UNIQUE(id,currency);
ALTER TABLE entries ADD currency currency_code NOT NULL DEFAULT 'INR',
 ADD FOREIGN KEY (gid,currency) REFERENCES circles(id,currency),
 ADD FOREIGN KEY (wallet,currency) REFERENCES wallets(id,currency);
ALTER TABLE transfers ADD currency currency_code NOT NULL DEFAULT 'INR',
 ADD FOREIGN KEY (src,currency) REFERENCES wallets(id,currency) ON DELETE CASCADE,
 ADD FOREIGN KEY (dst,currency) REFERENCES wallets(id,currency) ON DELETE CASCADE;
ALTER TABLE budgets ADD currency currency_code NOT NULL DEFAULT 'INR', DROP CONSTRAINT budgets_pkey, ADD PRIMARY KEY(uid,month,category,currency);
CREATE INDEX ON entries(payer,currency,day);
CREATE OR REPLACE VIEW personal AS
 SELECT payer AS uid,id,day,kind,category,title,amount,gid,created_at,currency FROM entries
 WHERE gid IS NULL AND state='posted'
 UNION ALL
 SELECT p.uid,e.id,e.day,e.kind,e.category,e.title,p.amount,e.gid,e.created_at,e.currency
 FROM parts p JOIN entries e ON e.id=p.entry_id
 WHERE e.state='posted' AND e.kind='expense' AND p.amount>0;
CREATE TABLE invitations(
 gid uuid REFERENCES circles, recipient uuid REFERENCES users ON DELETE CASCADE,
 expires timestamptz NOT NULL, PRIMARY KEY(gid,recipient)
);
CREATE INDEX ON invitations(recipient,expires);
ALTER TABLE users ADD google_sub text UNIQUE;
ALTER TABLE sessions ADD issued timestamptz NOT NULL DEFAULT now();
CREATE TABLE login_flows (
 state text PRIMARY KEY, browser text NOT NULL, verifier text NOT NULL, nonce text NOT NULL,
 device text, expires timestamptz NOT NULL
);
CREATE TABLE mobile_codes (
 digest text PRIMARY KEY, device text NOT NULL, uid uuid NOT NULL REFERENCES users ON DELETE CASCADE, expires timestamptz NOT NULL
);
CREATE FUNCTION clear_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.removed THEN
   NEW.google_sub:=NULL;
   DELETE FROM mobile_codes WHERE uid=NEW.id;
   DELETE FROM invitations WHERE recipient=NEW.id OR gid IN(SELECT id FROM circles WHERE owner=NEW.id);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_identity BEFORE UPDATE OF removed ON users FOR EACH ROW EXECUTE FUNCTION clear_identity();

INSERT INTO migrations VALUES('005_connected.sql','98a0015c39dd1172a27ce21324532c81d0ccad4d39b6d0669f022067b7a6ed4c');

-- 006_contributions.sql
ALTER TABLE entries DROP CONSTRAINT entries_method_check,
 ADD CHECK(method IN ('equal','percent','shares','exact','adjustment'));
ALTER TABLE circles ADD default_method text NOT NULL DEFAULT 'equal'
 CHECK(default_method IN ('equal','percent','shares','exact','adjustment'));
-- The recorder remains the sole author. Only multiple-payer bills use credits.
CREATE TABLE contributions (
 entry_id uuid NOT NULL, gid uuid NOT NULL, uid uuid NOT NULL,
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 99999999999),
 PRIMARY KEY(entry_id,uid),
 FOREIGN KEY(entry_id,gid) REFERENCES entries(id,gid),
 FOREIGN KEY(gid,uid) REFERENCES members(gid,uid)
);
CREATE FUNCTION check_paid() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM entries e WHERE e.id=NEW.entry_id AND e.kind='expense'
 AND e.amount=(SELECT sum(amount) FROM contributions WHERE entry_id=e.id)
 AND EXISTS (SELECT 1 FROM contributions WHERE entry_id=e.id AND uid=e.payer))
 THEN RAISE EXCEPTION 'Invalid payment allocation'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER paid_total AFTER INSERT ON contributions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_paid();
CREATE OR REPLACE VIEW balances AS
 SELECT m.gid,m.uid,coalesce(sum(d.delta),0) AS net FROM members m
 LEFT JOIN (
  SELECT e.gid,e.payer AS uid,e.amount AS delta FROM entries e
   WHERE e.gid IS NOT NULL AND e.state='posted' AND NOT EXISTS(SELECT 1 FROM contributions WHERE entry_id=e.id)
  UNION ALL SELECT c.gid,c.uid,c.amount FROM contributions c JOIN entries e ON c.entry_id=e.id WHERE e.state='posted'
  UNION ALL SELECT p.gid,p.uid,-p.amount FROM parts p JOIN entries e ON e.id=p.entry_id WHERE e.state='posted'
 ) d ON d.gid=m.gid AND d.uid=m.uid GROUP BY m.gid,m.uid;

INSERT INTO migrations VALUES('006_contributions.sql','f5fc80516caa4d6c3a6e8e6e64506f0c5fa5b089e76d5b28b7ea25690cf1aca7');

-- 007_phone.sql
-- A phone account may have no email. A linked identity can also be used by an
-- existing member. Demo identities never match a real Verify identity.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE sessions ADD COLUMN via_phone boolean NOT NULL DEFAULT false;
CREATE TABLE phone_identities(
  uid uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  provider text NOT NULL CHECK(provider IN ('local','twilio')),
  phone text NOT NULL CHECK(phone ~ '^[+][1-9][0-9]{7,14}$'),
  verified_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider,phone)
);
CREATE TABLE phone_challenges(
  digest text PRIMARY KEY,
  provider text NOT NULL CHECK(provider IN ('local','twilio')),
  phone text NOT NULL CHECK(phone ~ '^[+][1-9][0-9]{7,14}$'),
  sid text NOT NULL,
  native boolean NOT NULL,
  link_session text REFERENCES sessions(digest) ON DELETE CASCADE,
  attempts smallint NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  expires timestamptz NOT NULL,
  UNIQUE(provider,phone)
);
CREATE INDEX ON phone_challenges(expires);
CREATE FUNCTION erase_phone() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.removed THEN
   DELETE FROM phone_challenges c USING phone_identities i
      WHERE i.uid=NEW.id AND c.provider=i.provider AND c.phone=i.phone;
   DELETE FROM phone_identities WHERE uid=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER erase_phone BEFORE UPDATE OF removed ON users FOR EACH ROW EXECUTE FUNCTION erase_phone();

INSERT INTO migrations VALUES('007_phone.sql','a7ef1aa62fb835232a9a650a3c3d608687a8a72cb7ef98f2382bc24c69a65f6e');

-- 008_backups.sql
-- One operator policy per Outlay database. These operational rows are omitted
-- from logical backups so a restore starts with scheduling disabled.
CREATE TABLE backup_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  run_at text NOT NULL DEFAULT '02:00' CHECK (run_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata' CHECK (length(timezone) BETWEEN 1 AND 80),
  weekday smallint CHECK (weekday BETWEEN 0 AND 6),
  changed_at timestamptz NOT NULL DEFAULT now(),
  requested_at timestamptz,
  worker_seen timestamptz,
  keep_count integer CHECK (keep_count BETWEEN 1 AND 3650)
);
INSERT INTO backup_settings DEFAULT VALUES;
CREATE TABLE backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheduled_for date,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('running','succeeded','failed')),
  archive text,
  bytes bigint CHECK (bytes > 0),
  checksum text CHECK (checksum ~ '^[a-f0-9]{64}$'),
  detail text
);
CREATE INDEX backup_recent ON backup_runs(started_at DESC);
CREATE UNIQUE INDEX backup_once_per_day ON backup_runs(scheduled_for)
 WHERE scheduled_for IS NOT NULL AND status='succeeded';

INSERT INTO migrations VALUES('008_backups.sql','618026f65e728b99b588ab0f6fd99498bc0d2c103effce8b0d8d440d97e38e85');
COMMIT;
