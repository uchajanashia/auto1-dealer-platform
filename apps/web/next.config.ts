import type { NextConfig } from "next";
import path from "node:path";
const config: NextConfig = {
  distDir: process.env.AUTO1_WEB_BUILD_DIR ?? ".next",
  output: "standalone",
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  poweredByHeader: false,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "images.cdn.manheim.com", port: "", pathname: "/**" }],
    qualities: [65, 75],
  },
};
export default config;
