import { canManageBackups } from "./backups/routes.js";
import { scrypt, timingSafeEqual } from "node:crypto";
import { parse } from "cookie";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { db, transaction } from "./db.js";
import { label, Problem } from "./money.js";
import { digest, token, limit } from "./tokens.js";
import { provider } from "./sms.js";
import { beginPhone, completePhone, unlinkPhone } from "./phone.js";
import { workspace } from "./workspace.js";
export { digest, token, limit };
export const origin = process.env.APP_ORIGIN ?? "http://localhost:5173";
const secure = origin.startsWith("https://");
if (
  new URL(origin).origin !== origin ||
  (!secure && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
)
  throw Error("APP_ORIGIN needs an exact HTTPS origin or local HTTP origin");
if (process.env.OUTLAY_TLS === "yes" && (!secure || provider === "local"))
  throw Error("Hosted workspaces require HTTPS and production authentication.");
const cookie = secure ? "__Host-outlay" : "outlay";
const options = { httpOnly: true, secure, sameSite: "strict" as const, path: "/" };
const session = (req: Request) =>
  digest(
    req.get("X-Outlay") === "native"
      ? (/^Bearer ([a-zA-Z0-9_-]{43})$/.exec(req.get("authorization") ?? "")?.[1] ?? "")
      : (parse(req.headers.cookie ?? "")[cookie] ?? ""),
  );
let active = 0;
async function derive(password: string, salt: string) {
  if (active >= 3) throw new Problem(503, "Busy. Please retry shortly.");
  active++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (err, key) =>
        err ? reject(err) : resolve(key),
      ),
    );
  } finally {
    active--;
  }
}
export const auth = Router();
type Identity = {
  id: string;
  name: string;
  email: string | null;
  google?: boolean;
  phone?: string;
  viaPhone?: boolean;
};
async function issue(
  req: Request,
  res: Response,
  user: Identity,
  redirect = false,
  expectedHash?: string,
) {
  const raw = token();
  await transaction(async (c) => {
    if (
      expectedHash &&
      !(
        await c.query("SELECT id FROM users WHERE id=$1 AND hash=$2 AND NOT removed FOR SHARE", [
          user.id,
          expectedHash,
        ])
      ).rowCount
    )
      throw new Problem(401, "Sign in again");
    await c.query("DELETE FROM sessions WHERE digest=$1", [session(req)]);
    await c.query(
      "INSERT INTO sessions(digest,uid,expires,via_phone) VALUES($1,$2,now()+interval '7 days',$3)",
      [digest(raw), user.id, user.viaPhone === true],
    );
  });
  const identity = { ...user, canManageBackups: canManageBackups(user.id) };
  if (res.locals.native) return res.json({ ...identity, token: raw });
  res.cookie(cookie, raw, { ...options, maxAge: 604800000 });
  if (redirect) return res.redirect(303, "/");
  return res.json(identity);
}
const clientId = process.env.GOOGLE_CLIENT_ID;
const google =
  clientId && process.env.GOOGLE_CLIENT_SECRET
    ? new OAuth2Client(clientId, process.env.GOOGLE_CLIENT_SECRET, `${origin}/api/google/callback`)
    : undefined;
const passwords = process.env.PASSWORD_LOGIN === "yes" || (!secure && !process.env.PASSWORD_LOGIN);
const registration =
  passwords &&
  (process.env.PASSWORD_REGISTRATION === "yes" || (!secure && !process.env.PASSWORD_REGISTRATION));
if (process.env.OUTLAY_TLS === "yes" && !google && provider === "off" && !passwords)
  throw Error("Enable Google, Twilio Verify or password login before starting production.");
auth.get("/options", (_req, res) =>
  res.json({ google: !!google, passwords, registration, phone: provider, workspace }),
);
auth.post("/phone/start", async (req, res) => res.json(await beginPhone(req, res.locals.native, null)));
auth.post("/phone/verify", async (req, res) => {
  const user = await completePhone(req, res.locals.native, null);
  await issue(req, res, user);
});
const flowName = `${cookie}-flow`;
auth.get("/google/start", async (req, res) => {
  if (!google) throw new Problem(503, "Configure Google sign-in on this server");
  await limit(`google:${req.ip}`, 30, 600);
  const device = z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional()
    .parse(req.query.device);
  const state = token(),
    browser = token(),
    nonce = token();
  const { codeVerifier, codeChallenge } = await google.generateCodeVerifierAsync();
  await db.query("INSERT INTO login_flows VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes')", [
    digest(state),
    digest(browser),
    codeVerifier,
    nonce,
    device,
  ]);
  res.cookie(flowName, browser, { ...options, sameSite: "lax", maxAge: 600000 });
  res.redirect(
    google.generateAuthUrl({
      scope: ["openid", "email", "profile"],
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
      prompt: "select_account",
    }),
  );
});
auth.get("/google/callback", async (req, res) => {
  if (!google) throw new Problem(503, "Google sign-in unavailable");
  const { state, code } = z
    .object({ state: z.string().length(43), code: z.string().min(1).max(4096) })
    .parse(req.query);
  const browser = parse(req.headers.cookie ?? "")[flowName] ?? "";
  const flow = (
    await db.query(
      "DELETE FROM login_flows WHERE state=$1 AND browser=$2 AND expires>now() RETURNING *",
      [digest(state), digest(browser)],
    )
  ).rows[0];
  if (!flow) throw new Problem(403, "Expired sign-in. Start again.");
  res.clearCookie(flowName, { ...options, sameSite: "lax" });
  let identity: { sub: string; email: string; name?: string };
  try {
    const { tokens } = await google.getToken({ code, codeVerifier: flow.verifier });
    if (!tokens.id_token) throw Error();
    const ticket = await google.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
    identity = z
      .object({
        sub: z.string().min(1).max(255),
        email: z.email().max(254),
        email_verified: z.literal(true),
        nonce: z.literal(flow.nonce),
        name: z.string().optional(),
      })
      .parse(ticket.getPayload());
  } catch {
    throw new Problem(401, "Google could not verify your identity. Start again.");
  }
  const display = label.max(40).safeParse(identity.name);
  const user = await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,65))", [identity.sub]);
    const existing = (
      await c.query("SELECT id,name,email FROM users WHERE google_sub=$1 AND NOT removed", [
        identity.sub,
      ])
    ).rows[0];
    if (existing) return existing;
    const row = (
      await c.query(
        "INSERT INTO users(name,email,hash,google_sub) VALUES($1,$2,'',$3) ON CONFLICT DO NOTHING RETURNING id,name,email",
        [display.success ? display.data : "Member", identity.email.toLowerCase(), identity.sub],
      )
    ).rows[0];
    if (!row) throw new Problem(409, "This email already has another sign-in method. Use that method.");
    return row;
  });
  if (flow.device) {
    const raw = token();
    await db.query("INSERT INTO mobile_codes VALUES($1,$2,$3,now()+interval '2 minutes')", [
      digest(raw),
      flow.device,
      user.id,
    ]);
    return res
      .type("text/plain")
      .send(
        `Return to SpendMeld and paste this one-time code within two minutes. Never share this code.\n\n${raw}`,
      );
  }
  return issue(req, res, { ...user, google: true }, true);
});
auth.post("/google/mobile", async (req, res) => {
  if (!res.locals.native || !google) throw new Problem(403, "Mobile sign-in unavailable");
  await limit(`exchange:${req.ip}`, 30, 600);
  const { code, verifier } = z
    .strictObject({ code: z.string().length(43), verifier: z.string().length(64) })
    .parse(req.body);
  const row = (
    await db.query(
      "DELETE FROM mobile_codes m USING users u WHERE m.uid=u.id AND NOT u.removed AND digest=$1 AND device=$2 AND expires>now() RETURNING u.id,u.email,u.name",
      [digest(code), digest(verifier)],
    )
  ).rows[0];
  if (!row) throw new Problem(401, "Invalid or expired code");
  return issue(req, res, { ...row, google: true });
});

const credentials = z.strictObject({
  email: z
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(12).max(128),
});
for (const path of ["register", "login"]) {
  auth.post(`/${path}`, async (req, res) => {
    if (!passwords || (path === "register" && !registration))
      throw new Problem(403, "This login method is disabled");
    await limit(`auth:${req.ip}`, 40, 600);
    const data =
      path === "register"
        ? credentials.extend({ name: label.max(40) }).parse(req.body)
        : credentials.parse(req.body);
    const { email, password } = data;
    await limit(`user:${email}`, 10, 600);
    let user: { id: string; name: string; email: string };
    if ("name" in data) {
      const salt = token();
      const key = await derive(password, salt);
      const result = await db.query(
        "INSERT INTO users(name,email,hash) VALUES($1,$2,$3) RETURNING id,name,email",
        [data.name, email, `${salt}:${key.toString("hex")}`],
      );
      user = result.rows[0];
    } else {
      const row = (await db.query("SELECT * FROM users WHERE email=$1", [email])).rows[0];
      const [salt, hex] = row?.hash ? row.hash.split(":") : [token(), "00".repeat(64)];
      if (!timingSafeEqual(await derive(password, salt), Buffer.from(hex, "hex")) || !row?.hash)
        throw new Problem(401, "Invalid email or password");
      user = { id: row.id, name: row.name, email: row.email };
      return issue(req, res, user, false, row.hash);
    }
    await issue(req, res, user);
  });
}
auth.use(async (req, res, next) => {
  const user = (
    await db.query(
      `SELECT u.id,u.name,u.email,u.google_sub IS NOT NULL AS google,right(p.phone,4) AS phone,
 s.via_phone AS "viaPhone" FROM sessions s JOIN users u ON s.uid=u.id LEFT JOIN phone_identities p ON p.uid=u.id WHERE s.digest=$1 AND s.expires>now() AND NOT u.removed AND (NOT s.via_phone OR p.provider=$2)`,
      [session(req), provider],
    )
  ).rows[0];
  if (!user) throw new Problem(401, "Sign in to continue");
  res.locals.user = user;
  await limit(`api:${user.id}`, 240, 60);
  next();
});
auth.get("/me", (_req, res) =>
  res.json({ ...res.locals.user, canManageBackups: canManageBackups(res.locals.user.id) }),
);
auth.post("/account/profile", async (req, res) => {
  const name = label.max(40).parse(req.body?.name);
  const update = await db.query("UPDATE users SET name=$1 WHERE id=$2 AND NOT removed", [
    name,
    res.locals.user.id,
  ]);
  if (!update.rowCount) throw new Problem(404, "Account unavailable");
  res.json({ name });
});

auth.post("/account/password", async (req, res) => {
  const uid = res.locals.user.id;
  await limit(`password:${uid}`, 5, 600);
  const password = credentials.shape.password;
  const { current, next } = z.strictObject({ current: password, next: password }).parse(req.body);
  if (next === current || next.trim().length < 12)
    throw new Problem(400, "Choose a different password with at least 12 characters");
  const row = (await db.query("SELECT hash FROM users WHERE id=$1 AND NOT removed", [uid])).rows[0];
  if (!passwords || !row?.hash) throw new Problem(403, "This account does not use a SpendMeld password");
  const [oldSalt, hex] = row.hash.split(":");
  if (!timingSafeEqual(await derive(current, oldSalt), Buffer.from(hex, "hex")))
    throw new Problem(403, "Incorrect password");
  const salt = token();
  const hash = `${salt}:${(await derive(next, salt)).toString("hex")}`;
  await transaction(async (c) => {
    const updated = await c.query(
      "UPDATE users SET hash=$1 WHERE id=$2 AND hash=$3 AND NOT removed AND EXISTS (SELECT 1 FROM sessions WHERE digest=$4 AND uid=$2 AND expires>now())",
      [hash, uid, row.hash, session(req)],
    );
    if (!updated.rowCount) throw new Problem(409, "Sign in again and retry");
    await c.query("DELETE FROM sessions WHERE uid=$1 AND digest<>$2", [uid, session(req)]);
  });
  res.json({ ok: true });
});
auth.post("/account/phone/start", async (req, res) =>
  res.json(await beginPhone(req, res.locals.native, session(req))),
);
auth.post("/account/phone/verify", async (req, res) => {
  const { phone } = await completePhone(req, res.locals.native, session(req));
  res.json({ phone });
});
auth.delete("/account/phone", async (req, res) => {
  await unlinkPhone(session(req));
  res.json({ ok: true });
});
auth.post("/logout", async (req, res) => {
  await db.query("DELETE FROM sessions WHERE digest=$1 OR (uid=$2 AND $3)", [
    session(req),
    res.locals.user.id,
    req.body?.all === true,
  ]);
  res.clearCookie(cookie, options).json({ ok: true });
});
auth.delete("/account", async (req, res) => {
  const password = req.body?.password;
  const uid = res.locals.user.id;
  await limit(`deletion:${uid}`, 5, 600);
  const row = (await db.query("SELECT hash FROM users WHERE id=$1 AND NOT removed", [uid])).rows[0];
  if (!row) throw new Problem(404, "Account unavailable");
  if (!row.hash) {
    if (
      password !== "DELETE" ||
      !(
        await db.query(
          "SELECT 1 FROM sessions WHERE digest=$1 AND uid=$2 AND issued>now()-interval '5 minutes'",
          [session(req), uid],
        )
      ).rowCount
    )
      throw new Problem(403, "Sign in again, then type DELETE within five minutes");
  } else {
    credentials.shape.password.parse(password);
    const [salt, hex] = row.hash.split(":");
    if (!timingSafeEqual(await derive(password, salt), Buffer.from(hex, "hex")))
      throw new Problem(403, "Incorrect password");
  }
  await db.query("SELECT erase_account($1,$2)", [uid, session(req)]);
  res.clearCookie(cookie, options).json({ ok: true });
});
