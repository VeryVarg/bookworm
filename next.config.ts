import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // url-shortener is a separate project in this folder, so pin the app root here.
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
