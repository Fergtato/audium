import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const target = loadEnv("", at("."), "NAVIDROME").NAVIDROME_URL ?? "http://127.0.0.1:4533";
const proxy = Object.fromEntries(["/rest", "/auth"].map((p) => [p, { target, changeOrigin: true }]).concat([["/api", { target: "http://127.0.0.1:8090", changeOrigin: true }]]));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@cortex\/ui$/, replacement: at("./vendor/ui/src/index.ts") },
      { find: "@cortex/ui/styles.css", replacement: at("./vendor/ui/src/styles.css") },
      { find: "@cortex/ui/phone.css", replacement: at("./vendor/ui/src/phone.css") },
    ],
  },
  build: { target: "safari16", assetsInlineLimit: 0 },
  server: { host: true, proxy },
  preview: { host: true, proxy },
});
