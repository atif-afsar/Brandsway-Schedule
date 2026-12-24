import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The image library loads its own system files, which the bundler cannot see.
  outputFileTracingIncludes: { "/api/**": ["./node_modules/@img/**/*"] },
  // Local settings and test pictures must never travel to the server.
  outputFileTracingExcludes: { "/**": ["./.data/**/*", "./.env*", "./tests/**/*"] },
  poweredByHeader: false,
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          // Join and approval links contain secrets, so never pass our addresses to other sites.
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
