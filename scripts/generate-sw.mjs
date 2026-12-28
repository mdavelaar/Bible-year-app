import { createHash } from "node:crypto";
import { copyFile, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

function normalizeBasePath(value) {
  const trimmed = (value ?? "").trim().replace(/\/+$/, "");
  if (trimmed === "") return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

const SKIP_FILES = new Set(["sw.js", ".nojekyll"]);
const SKIP_EXT = new Set([".map"]);

async function walk(dir, files = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, files);
    } else {
      files.push(full);
    }
  }
  return files;
}

const basePath = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
const outDir = path.resolve("out");
const publicSw = path.resolve("public/sw.js");
const outSw = path.join(outDir, "sw.js");

await copyFile(publicSw, outSw);

const files = await walk(outDir);
const urls = new Set([`${basePath}/`, `${basePath}/index.html`]);

for (const file of files) {
  const rel = path.relative(outDir, file).split(path.sep).join("/");
  if (SKIP_FILES.has(rel) || SKIP_FILES.has(path.basename(rel))) continue;
  if (SKIP_EXT.has(path.extname(rel))) continue;
  urls.add(`${basePath}/${rel}`);
}

const list = [...urls].sort();
const version = createHash("sha256").update(list.join("\n")).digest("hex").slice(0, 12);

let sw = await readFile(outSw, "utf8");
sw = sw.replace(
  /\/\* CACHE_VERSION \*\/ const CACHE_VERSION = ".*?";/,
  `/* CACHE_VERSION */ const CACHE_VERSION = "${version}";`,
);
sw = sw.replace(
  /\/\* PRECACHE_URLS_START \*\/[\s\S]*?\/\* PRECACHE_URLS_END \*\//,
  `/* PRECACHE_URLS_START */\nconst PRECACHE_URLS = ${JSON.stringify(list, null, 2)};\n/* PRECACHE_URLS_END */`,
);

if (!sw.includes(`const CACHE_VERSION = "${version}"`) || !sw.includes("PRECACHE_URLS")) {
  throw new Error("Failed to inject service worker cache version or precache list.");
}

await writeFile(outSw, sw);
console.log(`Wrote ${outSw} with cache ${version} and ${list.length} precache URLs (base path "${basePath}").`);
