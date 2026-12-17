import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { createRequire } from "node:module";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";

const require = createRequire(import.meta.url);
const PDFJS = dirname(require.resolve("pdfjs-dist/package.json"));
const PDFJS_ASSETS = ["cmaps", "standard_fonts", "wasm", "iccs"];

/**
 * PDF.js necesita sus tablas de fuentes y sus módulos wasm. Se sirven desde
 * /pdfjs en desarrollo y se copian a dist/pdfjs al compilar: así todo queda
 * dentro de la app y nada se pide a internet.
 */
function pdfjsAssets(): Plugin {
  return {
    name: "kaizu-pdfjs-assets",
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req: { url?: string }, res, next) => {
        const path = normalize(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""));
        const [dir = ""] = path.split(/[\\/]/).filter(Boolean);
        const file = join(PDFJS, path);
        if (!PDFJS_ASSETS.includes(dir) || !file.startsWith(PDFJS) || !existsSync(file) || !statSync(file).isFile()) {
          return next();
        }
        if (file.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(options) {
      const out = options.dir ?? "dist";
      for (const dir of PDFJS_ASSETS) {
        cpSync(join(PDFJS, dir), join(out, "pdfjs", dir), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsAssets()],
  // Rutas relativas: sirve igual dentro de la app y en la demo web.
  base: "./",
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: "es2022",
    sourcemap: false,
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test-setup.ts"],
  },
});
