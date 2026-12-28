import type { MetadataRoute } from "next";
import { BASE_PATH, withBasePath } from "@/lib/base-path";

// Required for "output: export" (static hosting).
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bible Year",
    short_name: "Bible Year",
    description: "Bible in a Year 2027 readings",
    start_url: `${BASE_PATH}/`,
    scope: `${BASE_PATH}/`,
    display: "standalone",
    // Keep the app's paper palette so the iOS splash and status bar match the UI.
    // The terracotta Home Screen icon is full-bleed on its own.
    background_color: "#f4f0e8",
    theme_color: "#f4f0e8",
    orientation: "portrait",
    icons: [
      { src: withBasePath("/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: withBasePath("/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: withBasePath("/icon-512-maskable.png"), sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: withBasePath("/apple-touch-icon.png"), sizes: "180x180", type: "image/png" },
    ],
  };
}
