// Mirrors the basePath logic in next.config.ts so hand-written asset paths
// (icons, manifest, social preview image) point at the right folder.
function normalizeBasePath(value: string | undefined): string {
  const trimmed = (value ?? "").trim().replace(/\/+$/, "");
  if (trimmed === "") return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export const BASE_PATH = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

/** Prefix a root-relative path such as "/icon-192.png" with the base path. */
export function withBasePath(path: string): string {
  return `${BASE_PATH}${path}`;
}
