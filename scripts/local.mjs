// Start an isolated PostgreSQL development database, API and one hot-reload UI.
// The explicit OUTLAY_DEV_URL option assumes a pre-migrated local test database.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const mobile = process.argv.includes("--mobile");
const devURL = process.env.OUTLAY_DEV_URL;
const base = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  TMPDIR: process.env.TMPDIR,
  LANG: process.env.LANG,
  NODE_ENV: "development",
};
const api = {
  ...base,
  HOST: "127.0.0.1",
  BACKUP_ADMIN_ID: process.env.BACKUP_ADMIN_ID || "",
  PORT: "3000",
  APP_ORIGIN: "http://localhost:5173",
  SMS_PROVIDER: "local",
  PASSWORD_LOGIN: "yes",
  PASSWORD_REGISTRATION: "yes",
};
if (devURL) {
  const target = new URL(devURL);
  if (
    !["postgres:", "postgresql:"].includes(target.protocol) ||
    !["localhost", "127.0.0.1"].includes(target.hostname) ||
    target.search ||
    target.hash ||
    target.pathname.length < 2
  )
    throw Error(
      "OUTLAY_DEV_URL must point to an already migrated, dedicated local database without query parameters.",
    );
  api.DATABASE_URL = devURL;
} else {
  const config = ".env.dev";
  if (!existsSync(config)) {
    const password = () => randomBytes(32).toString("hex");
    writeFileSync(
      config,
      `APP_ORIGIN=http://localhost:5173\nPOSTGRES_PASSWORD=${password()}\nOUTLAY_PASSWORD=${password()}\n`,
      { flag: "wx", mode: 0o600 },
    );
  }
  const settings = parseEnv(readFileSync(config, "utf8"));
  if (!settings.OUTLAY_PASSWORD || !settings.POSTGRES_PASSWORD)
    throw Error("Missing development database credentials.");
  api.BACKUP_ADMIN_ID = settings.BACKUP_ADMIN_ID || api.BACKUP_ADMIN_ID;
  const env = { ...process.env, ...settings };
  const compose = (...args) =>
    execFileSync(
      "docker",
      [
        "compose",
        "-p",
        "outlay-dev",
        "--env-file",
        config,
        "-f",
        "compose.yaml",
        "-f",
        "compose.dev.yaml",
        ...args,
      ],
      { stdio: "inherit", env },
    );
  compose("up", "-d", "--wait", "db");
  compose("run", "--rm", "--build", "--no-deps", "migrate");
  Object.assign(api, {
    PGHOST: "127.0.0.1",
    PGPORT: "5433",
    PGDATABASE: "outlay",
    PGUSER: "outlay_app",
    PGPASSWORD: settings.OUTLAY_PASSWORD,
  });
}
const workers = [
  spawn(process.execPath, ["--watch", "--import", "tsx", "apps/api/src/server.ts"], {
    stdio: "inherit",
    env: api,
  }),
  spawn(
    process.execPath,
    [
      resolve("node_modules/vite/bin/vite.js"),
      "--host",
      "localhost",
      "--port",
      "5173",
      "--strictPort",
      ...(mobile ? ["--mode", "offline"] : []),
    ],
    { cwd: "apps/web", stdio: "inherit", env: base },
  ),
];
console.log(
  `SpendMeld ${mobile ? "mobile preview" : "web"} → http://localhost:5173   |   Test SMS → http://localhost:8025`,
);
let stopped = false;
function stop(code = 0) {
  if (stopped) return;
  stopped = true;
  process.exitCode = code;
  for (const worker of workers) if (worker.exitCode === null) worker.kill("SIGTERM");
}
for (const worker of workers) {
  worker.on("exit", (code) => stop(code ?? 1));
  worker.on("error", (e) => {
    console.error(e.message);
    stop(1);
  });
}
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => stop(0));
