import { createHash } from "node:crypto";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { finished, pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { z } from "zod";

const exclude = [
  "sessions",
  "limits",
  "phone_challenges",
  "login_flows",
  "mobile_codes",
  "invites",
  "invitations",
  "backup_settings",
  "backup_runs",
];
const archivePattern = /^outlay-\d{8}T\d{9}Z-[0-9a-f-]{36}\.dump\.age$/;
const toolEnv = { PATH: process.env.PATH, LANG: "C" };

export function outputConfig(env: NodeJS.ProcessEnv = process.env) {
  const recipient = z
    .string()
    .regex(/^age1([a-z0-9]{58}|pq1[a-z0-9]{1952})$/)
    .parse(env.BACKUP_RECIPIENT);
  const keep = z.coerce
    .number()
    .int()
    .min(1)
    .max(3650)
    .parse(env.BACKUP_KEEP || 14);
  const directory = resolve(env.BACKUP_DIR || "backups");
  return { recipient, keep, directory };
}
type Output = ReturnType<typeof outputConfig>;
export async function prepare(config: Output) {
  // Fail before accepting jobs if tools or a usable public recipient are missing.
  for (const [tool, args] of [
    ["age", ["-r", config.recipient]],
    ["pg_dump", ["--version"]],
    ["pg_restore", ["--version"]],
  ] as const) {
    const r = spawnSync(tool, args, { env: toolEnv, input: "", timeout: 10000 });
    if (r.status !== 0) throw Error("Check public recipient and backup dependencies.");
  }
  await mkdir(config.directory, { recursive: true, mode: 0o700 });
}
// Use the same explicit PG fields as the application. Do not allow a URI,
// service file or SSL environment override to redirect the backup process.
export function clientEnv(env: NodeJS.ProcessEnv) {
  const { PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD, PG_CA_FILE } = env;
  if (
    env.DATABASE_URL ||
    !PGHOST ||
    !PGDATABASE ||
    !PGUSER ||
    !PGPASSWORD ||
    !/^[-.a-z0-9:]+$/i.test(PGHOST) ||
    !/^[a-z_][a-z0-9_]{0,62}$/.test(PGDATABASE) ||
    !/^[0-9]{1,5}$/.test(PGPORT ?? "5432")
  )
    throw Error("Set dedicated PostgreSQL connection fields.");
  const tls = env.OUTLAY_TLS === "yes";
  if (!tls && !["localhost", "127.0.0.1", "::1", "db"].includes(PGHOST))
    throw Error("Verified PostgreSQL TLS required.");
  return {
    ...toolEnv,
    PGHOST,
    PGPORT: PGPORT ?? "5432",
    PGDATABASE,
    PGUSER,
    PGPASSWORD,
    PGCONNECT_TIMEOUT: "10",
    PGSSLMODE: tls ? "verify-full" : "disable",
    ...(tls ? { PGSSLROOTCERT: PG_CA_FILE || "system" } : {}),
  };
}
function success(proc: ChildProcess) {
  return new Promise<void>((ok, fail) => {
    proc.once("error", fail);
    proc.once("close", (code) => (code === 0 ? ok() : fail(Error("Backup command failed."))));
  });
}

export async function archive(config: Output, id: string, started: Date, signal: AbortSignal) {
  const filename = `${["outlay", started.toISOString().replace(/[-:.]/g, ""), id].join("-")}.dump.age`;
  if (!archivePattern.test(filename)) throw Error("Invalid backup name.");
  const final = join(config.directory, filename);
  const temp = `${final}.partial`;
  const checksum = `${final}.sha256`;
  const digest = createHash("sha256");
  const children: ChildProcess[] = [];
  const tasks: Promise<void>[] = [];
  const spawnJob = (tool: string, args: string[], env: NodeJS.ProcessEnv) => {
    const p = spawn(tool, args, { env, signal });
    children.push(p);
    p.stderr.resume();
    tasks.push(success(p));
    return p;
  };
  try {
    const source = spawnJob(
      "pg_dump",
      [
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        "--no-password",
        "--schema=public",
        "--lock-wait-timeout=30s",
        ...exclude.map((name) => `--exclude-table-data=public.${name}`),
      ],
      clientEnv(process.env),
    );
    source.stdin.end();
    const check = spawnJob("pg_restore", ["--no-owner", "--no-privileges", "--file=/dev/null"], toolEnv);
    const cipher = spawnJob("age", ["-r", config.recipient], toolEnv);
    check.stdout.resume();
    // Both consumers apply backpressure. Decode the whole custom archive for
    // validation while encrypting. Plain financial data never touches disk.
    tasks.push(finished(check.stdin));
    source.stdout.pipe(check.stdin);
    tasks.push(pipeline(source.stdout, cipher.stdin));
    const hash = new Transform({
      transform(chunk, _encoding, callback) {
        digest.update(chunk);
        callback(null, chunk);
      },
    });
    tasks.push(
      pipeline(cipher.stdout, hash, createWriteStream(temp, { flags: "wx", mode: 0o600, flush: true })),
    );
    await Promise.all(tasks);
    signal.throwIfAborted();
    const { size } = await stat(temp);
    if (!size) throw Error("Empty backup.");
    const sha = digest.digest("hex");
    await writeFile(`${checksum}.partial`, `${sha}  ${filename}\n`, {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(`${checksum}.partial`, checksum);
    try {
      await rename(temp, final);
    } catch (e) {
      await rm(checksum, { force: true });
      throw e;
    }
    return { filename, sha, size };
  } catch (e) {
    for (const p of children) if (p.exitCode === null) p.kill("SIGKILL");
    await Promise.allSettled(tasks);
    await Promise.all([temp, `${checksum}.partial`].map((path) => rm(path, { force: true })));
    throw e;
  }
}

// Only consider this worker's final regular files. Preserve the newly created
// file even if the clock has moved backwards. Never touch user-named archives.
export async function prune(config: Output, current: string) {
  const files = (await readdir(config.directory, { withFileTypes: true }))
    .filter((f) => f.isFile() && archivePattern.test(f.name) && f.name !== current)
    .map((f) => f.name)
    .sort()
    .reverse();
  for (const old of files.slice(config.keep - 1)) {
    const file = join(config.directory, old);
    await rm(file, { force: true });
    await rm(`${file}.sha256`, { force: true });
  }
}
