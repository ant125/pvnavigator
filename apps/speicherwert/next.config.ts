import type { NextConfig } from "next";

/**
 * Financial storage benefit app (speicherwert.pvnavigator.de). B11: the
 * calculation flow runs server-side through @speicherwert/store (behind
 * SPEICHERWERT_CALCULATION_ENABLED). Workspace packages are TypeScript
 * sources and must be transpiled.
 */
const nextConfig: NextConfig = {
  transpilePackages: [
    "@pv-auth/session",
    "@speicherwert/store",
    "@energy-economics/core",
    "@energy-simulation/core",
    "@pv-core/calculations",
    "@pvgis-adapter/core",
    "@bdew-profile/loader",
    "@heatpump-profile/loader",
    "@ev-profile/loader",
  ],
};

export default nextConfig;
