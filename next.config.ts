import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.ZENO_STANDALONE === "1" ? { output: "standalone" } : {}),
};

export default nextConfig;
