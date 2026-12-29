import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.ZENO_STANDALONE === "1" ? "standalone" : undefined,
  transpilePackages: ["@zeno/core"],
  poweredByHeader: false,
};

export default nextConfig;
