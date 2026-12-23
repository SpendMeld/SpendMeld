import { randomBytes, randomInt } from "node:crypto";
import { createServer } from "node:http";
import { z } from "zod";
import { Problem } from "./money.js";

export const phoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/);
const demoRange = /^\+120255501\d{2}$/;
const localhost = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
export function validateSms(env: NodeJS.ProcessEnv) {
  const provider = z.enum(["off", "local", "twilio"]).parse(env.SMS_PROVIDER || "off");
  const prefixes = (env.SMS_PREFIXES || "+91").split(",").map((s) => s.trim());
  const devHost = env.DATABASE_URL ? new URL(env.DATABASE_URL).hostname : (env.PGHOST ?? "localhost");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(devHost);
  if (
    provider === "local" &&
    (env.NODE_ENV !== "development" ||
      (!loopback && !(devHost === "db" && env.SMS_CONTAINER === "yes")) ||
      (env.HOST &&
        !["127.0.0.1", "localhost", "::1"].includes(env.HOST) &&
        env.SMS_CONTAINER !== "yes") ||
      !localhost.test(env.APP_ORIGIN ?? "http://localhost:5173") ||
      env.OUTLAY_TLS === "yes" ||
      env.WORKSPACE_MODE === "remote")
  )
    throw Error("The test inbox requires a development server on localhost with a local database.");
  if (
    provider === "twilio" &&
    (!/^VA[a-f0-9]{32}$/i.test(env.TWILIO_VERIFY_SERVICE_SID ?? "") ||
      !/^SK[a-f0-9]{32}$/i.test(env.TWILIO_API_KEY_SID ?? "") ||
      !env.TWILIO_API_KEY_SECRET?.trim() ||
      !prefixes.every((p) => /^\+[1-9]\d{0,5}$/.test(p)))
  )
    throw Error("Check Twilio Verify service, API key, secret and SMS_PREFIXES.");
  return { provider, prefixes };
}
const { provider, prefixes } = validateSms(process.env);
export { provider };
const service = process.env.TWILIO_VERIFY_SERVICE_SID;
const inbox = new Map<string, { phone: string; code: string; until: number }>();
const expired = () => {
  for (const [sid, msg] of inbox) if (msg.until <= Date.now()) inbox.delete(sid);
};

// This listener is separate from the public HTTP router. The developer Compose
// overlay publishes only its loopback port. Never tunnel or reverse-proxy it.
export function startInbox() {
  if (provider !== "local") return;
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    if (
      !["localhost:8025", "127.0.0.1:8025"].includes(req.headers.host ?? "") ||
      req.url !== "/" ||
      req.method !== "GET" ||
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      res.writeHead(403);
      res.end();
      return;
    }
    expired();
    const messages = Array.from(inbox.values())
      .reverse()
      .map((m) => `${m.phone}    ${m.code}    ${Math.ceil((m.until - Date.now()) / 1000)}s remaining`);
    res.end(
      "SpendMeld  /  Local SMS inbox\nNo real SMS sent. Refresh this tab after requesting a code.\n\n" +
        (messages.join("\n") || "No pending codes."),
    );
  });
  const timer = setInterval(expired, 30000).unref();
  server.on("close", () => {
    clearInterval(timer);
    inbox.clear();
  });
  return server.listen(8025, process.env.SMS_CONTAINER === "yes" ? "0.0.0.0" : "127.0.0.1");
}

const result = z.object({
  sid: z.string().regex(/^VE[0-9a-f]{32}$/i),
  service_sid: z.string(),
  to: phoneSchema,
  status: z.string(),
  channel: z.literal("sms"),
});
async function twilio(action: "Verifications" | "VerificationCheck", fields: Record<string, string>) {
  const basic = Buffer.from(
    `${process.env.TWILIO_API_KEY_SID}:${process.env.TWILIO_API_KEY_SECRET}`,
  ).toString("base64");
  try {
    const response = await fetch(`https://verify.twilio.com/v2/Services/${service}/${action}`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    });
    if (response.status === 429) throw new Problem(429, "SMS limit reached. Please try again later.");
    if (action === "VerificationCheck" && [400, 404].includes(response.status)) return null;
    if (!response.ok) throw Error();
    const verified = result.parse(await response.json());
    if (verified.service_sid !== service) throw Error();
    return verified;
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(503, "The SMS service is unavailable. Please try later.");
  }
}
export function allowed(phone: string) {
  if (provider === "off") throw new Problem(403, "Phone login is disabled.");
  if (provider === "local" && !demoRange.test(phone))
    throw new Problem(400, "Use a test number from +12025550100 to +12025550199.");
  if (provider === "twilio" && (!prefixes.some((p) => phone.startsWith(p)) || demoRange.test(phone)))
    throw new Problem(400, "SMS delivery is unavailable for this number.");
}
export async function sendSms(phone: string) {
  allowed(phone);
  if (provider === "local") {
    expired();
    for (const [id, msg] of inbox) if (msg.phone === phone) inbox.delete(id);
    const sid = `VE${randomBytes(16).toString("hex")}`;
    inbox.set(sid, {
      phone,
      code: String(randomInt(1000000)).padStart(6, "0"),
      until: Date.now() + 300000,
    });
    return sid;
  }
  const r = await twilio("Verifications", { To: phone, Channel: "sms" });
  if (!r || r.to !== phone || r.status !== "pending")
    throw new Problem(503, "Could not start verification.");
  return r.sid;
}
export async function checkSms(phone: string, sid: string, code: string) {
  allowed(phone);
  if (provider === "local") {
    const msg = inbox.get(sid);
    if (!msg || msg.until <= Date.now() || msg.phone !== phone || msg.code !== code) return false;
    inbox.delete(sid);
    return true;
  }
  const r = await twilio("VerificationCheck", { VerificationSid: sid, Code: code });
  return !!r && r.sid === sid && r.to === phone && r.status === "approved";
}
