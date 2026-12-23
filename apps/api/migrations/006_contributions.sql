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
