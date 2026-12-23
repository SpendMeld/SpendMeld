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
