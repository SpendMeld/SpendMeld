import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { db, transaction } from "./db.js";
const dir = new URL("../migrations/", import.meta.url);
try {
  await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(8900563)");
    await c.query("CREATE TABLE IF NOT EXISTS migrations(name text PRIMARY KEY,digest text NOT NULL)");
    for (const name of (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort()) {
      const sql = await readFile(new URL(name, dir), "utf8");
      const hash = createHash("sha256").update(sql).digest("hex");
      const applied = await c.query("SELECT digest FROM migrations WHERE name=$1", [name]);
      if (applied.rowCount) {
        if (applied.rows[0].digest !== hash) throw Error(`Changed migration: ${name}`);
        continue;
      }
      await c.query(sql);
      await c.query("INSERT INTO migrations VALUES($1,$2)", [name, hash]);
      console.log("Applied", name);
    }
    if (process.env.GRANT_RUNTIME === "yes") {
      const role = process.env.OUTLAY_RUNTIME_ROLE ?? "outlay_app";
      if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role)) throw Error("Invalid PostgreSQL role name");
      await c.query(`GRANT USAGE ON SCHEMA public TO "${role}";
 GRANT SELECT ON migrations TO "${role}";
 GRANT SELECT, INSERT, UPDATE ON backup_settings, backup_runs TO "${role}";
 GRANT UPDATE(name,hash) ON users TO "${role}";
 GRANT UPDATE(archived) ON circles TO "${role}";
 GRANT SELECT,INSERT,UPDATE,DELETE ON phone_challenges,login_flows,mobile_codes,invitations,schedules TO "${role}";
 GRANT SELECT, INSERT ON contributions,wallets TO "${role}";
 GRANT SELECT, INSERT, DELETE ON phone_identities, transfers, templates TO "${role}";
 REVOKE ALL ON FUNCTION erase_account(uuid,text) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION erase_account(uuid,text) TO "${role}";
 GRANT SELECT ON users,sessions,limits,circles,members,invites,budgets,entries,parts,balances,personal TO "${role}";
 GRANT INSERT ON users,circles,members,entries,parts TO "${role}";
 GRANT UPDATE(state,changed_at) ON entries TO "${role}";
 GRANT INSERT,UPDATE,DELETE ON sessions,limits,invites,budgets TO "${role}";`);
    }
  });
} finally {
  await db.end();
}
