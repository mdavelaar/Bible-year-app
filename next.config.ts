import type { NextConfig } from "next";

// Optional subpath for hosting under a folder, e.g. GitHub Pages project sites
// (https://<user>.github.io/<repo>/). Set NEXT_PUBLIC_BASE_PATH="/<repo>" for that.
// Leave it unset (or "") when the site is served from the root of a domain
// (Vercel, Cloudflare Pages, a custom domain, or <user>.github.io).
function normalizeBasePath(value: string | undefined): string {
  const trimmed = (value ?? "").trim().replace(/\/+$/, "");
  if (trimmed === "") return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

const basePath = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

const nextConfig: NextConfig = {
  // Produce a plain static site in ./out that any static host can serve.
  output: "export",
  images: { unoptimized: true },
  basePath,
  assetPrefix: basePath,
};

export default nextConfig;
