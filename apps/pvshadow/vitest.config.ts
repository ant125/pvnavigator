import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // The guard-database tests share one local schema; run files one at a time.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "server-only": path.resolve(
        __dirname,
        "../../node_modules/next/dist/compiled/server-only/empty.js",
      ),
      "@": path.resolve(__dirname, "src"),
      "@geocoding/core": path.resolve(__dirname, "../../packages/geocoding/src/index.ts"),
    },
  },
});
