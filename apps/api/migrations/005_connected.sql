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
