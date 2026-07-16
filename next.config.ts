import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Prerenders a static shell (hero, nav, footer) and streams the dynamic
  // history timeline into it; also enables "use cache" for the event queries.
  cacheComponents: true,
};

export default nextConfig;
