import type { NextConfig } from "next";

/**
 * Financial storage benefit app (speicherwert.pvnavigator.de). B10 skeleton:
 * session reader only. Physics and persistence packages are added when the
 * calculation flow is wired (B11).
 */
const nextConfig: NextConfig = {
  transpilePackages: [
    "@pv-auth/session",
    // Bench branch: Speicherwert chunk benchmark (store + shared engine).
    "@speicherwert/store",
    "@energy-simulation/core",
    "@energy-economics/core",
    "@pv-core/calculations",
    "@pvgis-adapter/core",
    "@bdew-profile/loader",
    "@heatpump-profile/loader",
    "@ev-profile/loader",
    "@pv-methodology/registry",
  ],
};

export default nextConfig;
