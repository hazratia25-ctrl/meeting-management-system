import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const noStore = [
      { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, max-age=0" },
      { key: "CDN-Cache-Control", value: "no-store" },
      { key: "Vercel-CDN-Cache-Control", value: "no-store" },
    ];
    return [
      { source: "/icon.svg", headers: noStore },
      { source: "/install-icon.svg", headers: noStore },
      { source: "/manifest.webmanifest", headers: noStore },
      { source: "/sw.js", headers: noStore },
      { source: "/favicon.ico", headers: noStore },
    ];
  },
};

export default nextConfig;
