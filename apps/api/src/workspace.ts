import { z } from "zod";
// The alternative is another complete deployment. No database selector, auth
// cookie, query string or connection secret travels between the deployments.
export function readWorkspace(env: NodeJS.ProcessEnv) {
  const mode = z
    .enum(["local", "remote"])
    .parse(env.WORKSPACE_MODE || (env.OUTLAY_TLS === "yes" ? "remote" : "local"));
  const origin = new URL(env.APP_ORIGIN ?? "http://localhost:5173");
  const other = env.ALTERNATE_WORKSPACE_URL;
  if (!other) return { mode, alternate: null };
  const url = new URL(other);
  const loopback = (u: URL) => ["localhost", "127.0.0.1"].includes(u.hostname);
  if (
    other !== url.origin ||
    url.hostname === origin.hostname ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && loopback(url) && loopback(origin) && origin.protocol === "http:"))
  )
    throw Error("Use another trusted HTTPS origin on a distinct hostname for ALTERNATE_WORKSPACE_URL.");
  return { mode, alternate: url.origin };
}
export const workspace = readWorkspace(process.env);
