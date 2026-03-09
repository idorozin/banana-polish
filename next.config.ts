import type { NextConfig } from "next";
const projectRoot = process.env.INIT_CWD || process.cwd();

const nextConfig: NextConfig = {
  serverExternalPackages: ['jszip'],
  turbopack: {
    root: projectRoot,
  },
};

export default nextConfig;
