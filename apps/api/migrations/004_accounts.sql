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
