import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // Local Supabase integration tests run against one database; keep files serial.
    fileParallelism: false,
  },
});
