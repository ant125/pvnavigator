import type { NextConfig } from "next";

/**
 * Financial storage benefit app (speicherwert.pvnavigator.de). B10 skeleton:
 * session reader only. Physics and persistence packages are added when the
 * calculation flow is wired (B11).
 */
const nextConfig: NextConfig = {
  transpilePackages: ["@pv-auth/session"],
};

export default nextConfig;
