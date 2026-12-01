import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // A stale service worker would pin every phone to an old app shell: browsers must revalidate it.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
