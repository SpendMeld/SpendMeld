import type { Request } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { db, transaction } from "./db.js";
import { label, Problem } from "./money.js";
import { digest, limit, token } from "./tokens.js";
import { allowed, checkSms, phoneSchema, provider, sendSms } from "./sms.js";

// The provider is fixed at startup. Local exercises cannot use up the
// delivery budget of a Verify deployment that shares this database.
const scope = (key: string) => [provider, key].join(":");
const badCode = () =>
  new Problem(400, "Incorrect or expired code. Check the latest message or request a new one.");
async function primary(key: string, c: PoolClient | typeof db) {
  const row = (
    await c.query(
      "SELECT uid FROM sessions s JOIN users u ON s.uid=u.id WHERE s.digest=$1 AND NOT s.via_phone AND NOT u.removed AND u.email IS NOT NULL AND s.expires>now() AND s.issued>now()-interval '5 minutes' FOR UPDATE OF s",
      [key],
    )
  ).rows[0];
  if (!row)
    throw new Problem(
      403,
      "Sign in again with Google or your password within five minutes to change your number.",
    );
  return row.uid as string;
}

export async function beginPhone(req: Request, native: boolean, link: string | null) {
  const { phone } = z.strictObject({ phone: phoneSchema }).parse(req.body);
  allowed(phone);
  if (link) await primary(link, db);
  await limit(scope(`sms-ip:${req.ip}`), 15, 600);
  await limit(scope(`sms-pause:${phone}`), 1, 45);
  await limit(scope(`sms-number:${phone}`), 5, 3600);
  await limit(scope("sms-total"), 100, 3600);
  const challenge = token();
  const sid = await sendSms(phone);
  await db.query(
    "INSERT INTO phone_challenges(digest,provider,phone,sid,native,link_session,expires) VALUES($1,$2,$3,$4,$5,$6,now()+interval '5 minutes') ON CONFLICT(provider,phone) DO UPDATE SET digest=excluded.digest,sid=excluded.sid,native=excluded.native,link_session=excluded.link_session,expires=excluded.expires,attempts=0",
    [digest(challenge), provider, phone, sid, native, link],
  );
  return { challenge, expiresIn: 300, retryIn: 45 };
}
export async function completePhone(req: Request, native: boolean, link: string | null) {
  if (provider === "off") throw new Problem(403, "Phone login is disabled.");
  const { challenge, code, name } = z
    .strictObject({
      challenge: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
      code: z.string().regex(/^\d{6}$/),
      name: label.max(40).optional(),
    })
    .parse(req.body);
  await limit(scope(`sms-check:${req.ip}`), 50, 600);
  const key = digest(challenge);
  // Reserve an attempt atomically before calling Verify. Never hold a database
  // connection across an outbound HTTP request.
  const item = (
    await db.query(
      "UPDATE phone_challenges SET attempts=attempts+1 WHERE digest=$1 AND provider=$2 AND native=$3 AND link_session IS NOT DISTINCT FROM $4 AND attempts<5 AND expires>now() RETURNING phone,sid",
      [key, provider, native, link],
    )
  ).rows[0];
  if (!item || !(await checkSms(item.phone, item.sid, code))) throw badCode();
  return transaction(async (c) => {
    const uid = link ? await primary(link, c) : null;
    // A concurrent successful check, expiry or resend invalidates this response.
    const claimed = await c.query(
      "DELETE FROM phone_challenges WHERE digest=$1 AND sid=$2 AND expires>now() RETURNING phone",
      [key, item.sid],
    );
    if (!claimed.rowCount) throw badCode();
    const phone: string = item.phone;
    const existing = (
      await c.query(
        "SELECT u.id,u.name,u.email,u.google_sub IS NOT NULL AS google FROM phone_identities p JOIN users u ON u.id=p.uid WHERE p.phone=$1 AND p.provider=$2 AND NOT u.removed",
        [phone, provider],
      )
    ).rows[0];
    if (uid) {
      if (existing)
        throw new Problem(409, "This phone already has an account. Sign in with that account.");
      await c.query("INSERT INTO phone_identities(uid,provider,phone) VALUES($1,$2,$3)", [
        uid,
        provider,
        phone,
      ]);
      return { id: uid, name: "", email: null, phone: phone.slice(-4), viaPhone: false };
    }
    const user =
      existing ??
      (
        await c.query("INSERT INTO users(name,hash) VALUES($1,'') RETURNING id,name,email", [
          name ?? `Member ${token().slice(0, 5)}`,
        ])
      ).rows[0];
    if (!existing)
      await c.query("INSERT INTO phone_identities(uid,provider,phone) VALUES($1,$2,$3)", [
        user.id,
        provider,
        phone,
      ]);
    return {
      id: user.id as string,
      name: user.name as string,
      email: user.email as string | null,
      google: !!user.google,
      phone: phone.slice(-4),
      viaPhone: true,
    };
  });
}
export async function unlinkPhone(key: string) {
  await transaction(async (c) => {
    const uid = await primary(key, c);
    await c.query(
      "DELETE FROM phone_challenges c USING phone_identities i WHERE i.uid=$1 AND c.provider=i.provider AND c.phone=i.phone",
      [uid],
    );
    await c.query("DELETE FROM phone_identities WHERE uid=$1", [uid]);
    await c.query("DELETE FROM sessions WHERE uid=$1 AND via_phone", [uid]);
  });
}
