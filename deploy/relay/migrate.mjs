// Run only from a trusted operator machine with direct database connections.
// No Auth exports, passwords, refresh tokens or device private keys are copied.
import pg from "pg";

const destination = process.env.SYNC_URL;
const apply = process.argv[2] === "--apply";
let from, to;
class MigrationError extends Error {}
function requireState(ok, reason) {
  if (!ok) throw new MigrationError(reason);
}
async function migrate() {
  requireState(
    process.env.SOURCE_DATABASE_URL &&
      process.env.TARGET_DATABASE_URL &&
      /^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(destination ?? "") &&
      new URL(destination).origin === destination,
    "Set SOURCE_DATABASE_URL, TARGET_DATABASE_URL and the exact HTTPS SYNC_URL",
  );
  const options = { connectionTimeoutMillis: 10000, lock_timeout: 10000 };
  from = new pg.Client({ ...options, connectionString: process.env.SOURCE_DATABASE_URL });
  to = new pg.Client({ ...options, connectionString: process.env.TARGET_DATABASE_URL });
  await from.connect();
  await to.connect();
  await from.query("begin isolation level repeatable read read only");
  await to.query("begin");
  await to.query("lock table auth.users, sm_private.rooms in access exclusive mode");
  const {
    rows: [{ empty }],
  } = await to.query(`select not exists(select from auth.users)
    and not exists(select from sm_private.rooms) and to_regclass('auth.sm_devices') is not null as empty`);
  requireState(empty, "Target must be a freshly initialized relay");
  const {
    rows: [state],
  } = await from.query(
    `select
    (select count(*)::int from sm_private.rooms) as rooms,
    (select count(*)::int from sm_private.events) as events,
    (select count(*)::int from sm_private.members) as memberships,
    (select count(distinct member)::int from sm_private.members) as devices,
    (select count(distinct member)::int from sm_private.members
      join sm_private.transfers using(member) where destination=$1) as ready,
    exists(select from sm_private.rooms where candidate is not null or invite_hash is not null) as invites,
    exists(select from sm_private.rooms r where r.head<>(select count(*) from sm_private.events e where e.gid=r.gid)) as incomplete,
    has_function_privilege('authenticated','public.sm_groups(jsonb)','execute')
       or has_function_privilege('authenticated','public.sm_sync(jsonb)','execute') as writable`,
    [destination],
  );
  console.log("Source totals", state);
  requireState(state.rooms > 0 && !state.incomplete, "Missing rooms or incomplete history");
  requireState(!state.invites, "Cancel outstanding invitations first");
  requireState(state.ready === state.devices, "Prepare every active device for this exact destination");
  requireState(
    !apply || !state.writable,
    "Freeze both source RPCs and drain in-flight writes before applying",
  );
  // Fixed, allowlisted columns in FK order. Retain the IDs of former authors for signed history.
  async function copy(table, fields, select, args = []) {
    await from.query(`declare sm_copy no scroll cursor for ${select}`, args);
    let total = 0;
    for (;;) {
      const { rows } = await from.query("fetch forward 100 from sm_copy");
      if (!rows.length) break;
      const values = [];
      const placeholders = rows.map(
        (row) =>
          "(" +
          fields
            .split(",")
            .map((k) => `$${values.push(row[k])}`)
            .join(",") +
          ")",
      );
      const inserted = await to.query(
        `insert into ${table}(${fields}) values ${placeholders.join(",")}`,
        values,
      );
      total += inserted.rowCount;
    }
    await from.query("close sm_copy");
    return total;
  }
  await copy(
    "auth.users",
    "id",
    "select member as id from sm_private.members union select actor from sm_private.events",
  );
  const devices = await copy(
    "auth.sm_devices",
    "member,digest",
    "select distinct member,digest from sm_private.transfers join sm_private.members using(member) where destination=$1",
    [destination],
  );
  const rooms = await copy(
    "sm_private.rooms",
    "gid,owner_id,epoch,revision,head",
    "select gid,owner_id,epoch,revision,head from sm_private.rooms",
  );
  const memberships = await copy(
    "sm_private.members",
    "gid,member,envelope",
    "select gid,member,envelope from sm_private.members",
  );
  const events = await copy(
    "sm_private.events",
    "gid,seq,eid,actor,epoch,payload",
    "select gid,seq,eid,actor,epoch,payload from sm_private.events",
  );
  requireState(
    devices === state.devices &&
      events === state.events &&
      rooms === state.rooms &&
      memberships === state.memberships,
    "Count mismatch",
  );
  await from.query("rollback");
  await to.query(apply ? "commit" : "rollback");
  console.log(apply ? "Migration committed" : "Dry run passed. Target rolled back.");
}
migrate()
  .catch((err) => {
    console.error(
      "Migration stopped.",
      err.code || (err instanceof MigrationError ? err.message : "Check connections and schema."),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.allSettled([from?.end(), to?.end()]);
  });
