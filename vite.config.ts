/** Vite frontend build & local dev server configuration. */
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const pkgJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { readonly version?: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkgJson.version ?? "0.0.0"),
  },
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: "./src/routes",
      generatedRouteTree: "./src/routeTree.gen.ts",
      routeFileIgnorePrefix: "-",
      quoteStyle: "single",
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    target: "es2023",
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react-vendor",
              test: /node_modules[/\\](?:react|react-dom|scheduler)[/\\]/,
              priority: 40,
            },
            {
              name: "tanstack-vendor",
              test: /node_modules[/\\]@tanstack[/\\]/,
              priority: 30,
            },
            {
              name: "convex-vendor",
              test: /node_modules[/\\](?:convex|@convex-dev)[/\\]/,
              priority: 25,
            },
            {
              name: "stripe-vendor",
              test: /node_modules[/\\]@stripe[/\\]/,
              priority: 24,
            },
            {
              name: "ui-vendor",
              test: /node_modules[/\\](?:@hugeicons)[/\\]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
});
