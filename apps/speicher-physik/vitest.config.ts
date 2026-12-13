import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
  resolve: {
    alias: {
      "server-only": path.resolve(__dirname, "src/test/server-only-stub.ts"),
      "@": path.resolve(__dirname, "src"),
      "@pv-auth/session": path.resolve(
        __dirname,
        "../../packages/auth-session/src/index.ts"
      ),
      "@pv-access/core": path.resolve(
        __dirname,
        "../../packages/pv-access/src/index.ts"
      ),
      "@heatpump-profile/loader": path.resolve(
        __dirname,
        "../../packages/heatpump-profile/src/index.ts"
      ),
      "@ev-profile/loader": path.resolve(
        __dirname,
        "../../packages/ev-profile/src/index.ts"
      ),
      "@energy-simulation/core/scenario": path.resolve(
        __dirname,
        "../../packages/energy-simulation/src/scenario"
      ),
      "@energy-simulation/core/pvWeatherFormat": path.resolve(
        __dirname,
        "../../packages/energy-simulation/src/pvWeather/format.ts"
      ),
      "@energy-simulation/core/pvWeather": path.resolve(
        __dirname,
        "../../packages/energy-simulation/src/pvWeather/index.ts"
      ),
      "@energy-simulation/core/zeroStorageBaseline": path.resolve(
        __dirname,
        "../../packages/energy-simulation/src/zeroStorageBaseline.ts"
      ),
      "@energy-simulation/core": path.resolve(
        __dirname,
        "../../packages/energy-simulation/src/index.ts"
      ),
      "@bdew-profile/loader/calendar": path.resolve(
        __dirname,
        "../../packages/bdew-profile/src/bdewCalendar.ts"
      ),
      "@bdew-profile/loader": path.resolve(
        __dirname,
        "../../packages/bdew-profile/src/index.ts"
      ),
    },
  },
});
