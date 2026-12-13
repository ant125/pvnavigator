// Research-only resolver config for vite-node. Mirrors the aliases in
// apps/speicher-physik/vitest.config.ts (incl. the server-only test stub) so
// production modules can be imported unchanged outside Next.js.
import path from "node:path";
import { defineConfig } from "vite";

const root = path.resolve(__dirname, "../..");
const app = path.join(root, "apps/speicher-physik");

export default defineConfig({
  resolve: {
    alias: {
      "server-only": path.join(app, "src/test/server-only-stub.ts"),
      "@/": path.join(app, "src") + "/",
      "@pv-core/calculations": path.join(root, "packages/pv-core/src/index.ts"),
      "@pvgis-adapter/core": path.join(root, "packages/pvgis-adapter/src/index.ts"),
      "@heatpump-profile/loader": path.join(root, "packages/heatpump-profile/src/index.ts"),
      "@ev-profile/loader": path.join(root, "packages/ev-profile/src/index.ts"),
      "@bdew-profile/loader/calendar": path.join(root, "packages/bdew-profile/src/bdewCalendar.ts"),
      "@bdew-profile/loader/chart": path.join(root, "packages/bdew-profile/src/chartData.ts"),
      "@bdew-profile/loader": path.join(root, "packages/bdew-profile/src/index.ts"),
    },
  },
});
