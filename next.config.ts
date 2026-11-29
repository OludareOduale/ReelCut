import type { NextConfig } from "next";

// The UI is shipped as a static export and loaded by Electron from the
// `app://` protocol (see electron/main.ts). No Next.js server runs at runtime.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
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
