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
