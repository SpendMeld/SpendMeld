import { defineConfig } from "vite";
export default defineConfig(({ mode, command }) => ({
  server: { strictPort: true, proxy: { "/api": "http://127.0.0.1:3000" } },
  build: {
    assetsInlineLimit: 0,
    outDir: mode === "offline" ? "dist-mobile" : "dist",
    target: ["es2022", "safari16", "chrome100"],
    chunkSizeWarningLimit: 800,
  },
  plugins:
    mode === "offline" && command === "build"
      ? [
          {
            name: "offline-policy",
            transformIndexHtml(html: string) {
              return html.replace(
                "<head>",
                `<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; style-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'">`,
              );
            },
          },
        ]
      : [],
}));
