/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV === "development";

const nextConfig = {
  // Production: static export to ./out, served by FastAPI on the same origin.
  ...(isDev ? {} : { output: "export" }),
  images: { unoptimized: true },
  eslint: { ignoreDuringBuilds: true },
  // Dev only: proxy /api to a locally running backend (BACKEND_URL, default :8000).
  ...(isDev
    ? {
        async rewrites() {
          const target = process.env.BACKEND_URL || "http://localhost:8000";
          return [{ source: "/api/:path*", destination: `${target}/api/:path*` }];
        },
      }
    : {}),
};

export default nextConfig;
