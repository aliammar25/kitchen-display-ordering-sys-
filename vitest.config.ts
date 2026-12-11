/**
 * Vitest unit & property-based test runner configuration (`npm test`).
 *
 * Runs all `*.test.{ts,tsx}` files colocated inside `src/`, `convex/`, and `worker/`
 * using a jsdom browser environment and `src/test/setup.ts`.
 * Rarely needs edits unless you add a new top-level source directory with tests.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

const pkgJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { readonly version?: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkgJson.version ?? "0.0.0"),
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: false,
    include: [
      "src/**/*.test.{ts,tsx}",
      "convex/**/*.test.ts",
      "worker/**/*.test.ts",
    ],
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    restoreMocks: true,
  },
});
