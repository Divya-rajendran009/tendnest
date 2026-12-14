import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // A static site in out/: served as-is on the web and packed inside the Android app (see capacitor.config.ts).
  output: "export",
  // A static site has no image server, so the photos in public/images are served as they are.
  images: { unoptimized: true },
};

export default nextConfig;
