import { createHash, randomBytes } from "node:crypto";
import { db } from "./db.js";
import { Problem } from "./money.js";
export const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export async function limit(key: string, max: number, seconds: number) {
  const { rows } = await db.query(
    `INSERT INTO limits VALUES($1,1,now()+$2::int*interval '1 second')
 ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN limits.expires<=now() THEN 1 ELSE limits.hits+1 END,
 expires=CASE WHEN limits.expires<=now() THEN excluded.expires ELSE limits.expires END RETURNING hits`,
    [digest(key), seconds],
  );
  if (rows[0].hits > max) throw new Problem(429, "Too many requests. Try again later.");
}
