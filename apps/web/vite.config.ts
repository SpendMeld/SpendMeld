import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode, command }) => {
  const sync = mode === "sync";
  const env = loadEnv(mode, process.cwd());
  const gateway = env.VITE_SYNC_URL;
  const url = gateway || env.VITE_SUPABASE_URL;
  const validGateway = (value: string) => {
    try {
      const origin = new URL(value);
      return (
        value.length <= 255 &&
        (origin.protocol === "https:" ||
          (origin.protocol === "http:" && ["127.0.0.1", "localhost"].includes(origin.hostname))) &&
        origin.origin === value &&
        /^[a-z0-9.-]+$/.test(origin.hostname) &&
        !origin.hostname.endsWith(".supabase.co")
      );
    } catch {
      return false;
    }
  };
  if (
    sync &&
    (command !== "build" ||
      (gateway
        ? !validGateway(gateway) || !!env.VITE_SUPABASE_URL || !!env.VITE_SUPABASE_PUBLISHABLE_KEY
        : !/^https:\/\/[a-z0-9]{12,32}\.supabase\.co$/.test(url ?? "") ||
          !/^sb_publishable_[A-Za-z0-9_-]{12,128}$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "")))
  ) {
    throw Error("Use VITE_SYNC_URL alone, or VITE_SUPABASE_URL with VITE_SUPABASE_PUBLISHABLE_KEY");
  }
  const connect = sync ? gateway || `${url} ${url.replace("https:", "wss:")}` : "'none'";
  return {
    server: { strictPort: true, proxy: { "/api": "http://127.0.0.1:3000" } },
    build: {
      assetsInlineLimit: 0,
      outDir: sync ? "dist-sync" : mode === "offline" ? "dist-mobile" : "dist",
      target: ["es2022", "safari16", "chrome100"],
      chunkSizeWarningLimit: 800,
    },
    plugins:
      (mode === "offline" || sync) && command === "build"
        ? [
            {
              name: "local-vault",
              buildStart() {
                if (!sync) return;
                mkdirSync("../../application/build", { recursive: true });
                execFileSync(
                  "dart",
                  ["compile", "js", "--csp", "-O2", "tool/sync_web.dart", "-o", "build/group-sync.js"],
                  { cwd: "../../application", stdio: "inherit" },
                );
                const dependencies = readFileSync(
                  "../../application/build/group-sync.js.deps",
                  "utf8",
                ).split(/\r?\n/);
                const packages = new Set(
                  dependencies
                    .filter((line) => line.startsWith("file:") && line.includes("/hosted/pub.dev/"))
                    .map((line) => line.split("/lib/")[0]),
                );
                const notices = [...packages]
                  .sort()
                  .map(
                    (root) =>
                      `${root.split("/").at(-1)}\n${readFileSync(new URL(`${root}/LICENSE`), "utf8")}`,
                  );
                this.emitFile({
                  type: "asset",
                  fileName: "group-sync-licenses.txt",
                  source: notices.join("\n\n"),
                });
                this.emitFile({
                  type: "asset",
                  fileName: "group-sync.js",
                  source: readFileSync("../../application/build/group-sync.js"),
                });
              },
              transformIndexHtml(html: string) {
                return html.replace(
                  "<head>",
                  `<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src ${connect}; style-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'">${sync ? '<script src="/group-sync.js" defer></script>' : ""}`,
                );
              },
            },
          ]
        : [],
  };
});
