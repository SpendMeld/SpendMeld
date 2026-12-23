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
