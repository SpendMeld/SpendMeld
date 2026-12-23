import { readFileSync } from "node:fs";
import pg from "pg";
if (!process.env.DATABASE_URL && !process.env.PGHOST) throw Error("Set DATABASE_URL or PGHOST");
const remote = process.env.OUTLAY_TLS === "yes";
if (remote && process.env.DATABASE_URL) throw Error("Use PG variables for verified remote TLS");
export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ...(remote
    ? {
        ssl: {
          rejectUnauthorized: true,
          minVersion: "TLSv1.2" as const,
          ca: process.env.PG_CA_FILE ? readFileSync(process.env.PG_CA_FILE, "utf8") : undefined,
        },
      }
    : {}),
  max: 12,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
  idle_in_transaction_session_timeout: 15000,
});
db.on("error", () => console.error("Idle PostgreSQL connection failed"));
export async function transaction<T>(fn: (c: pg.PoolClient) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
}
