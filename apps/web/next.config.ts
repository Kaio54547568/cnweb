import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  async rewrites() {
    return {
      fallback: [{ source: "/jlpt/:asset*", destination: "/api/v1/jlpt/:asset*" }],
    };
  },
};

export default nextConfig;
