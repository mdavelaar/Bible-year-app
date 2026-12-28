export const APPEARANCE_STORAGE_KEY = "bible-year-appearance";

export type AppearanceMode = "auto" | "light" | "dark";

export const LIGHT_THEME_COLOR = "#f4f0e8";
export const DARK_THEME_COLOR = "#121411";

export function isAppearanceMode(value: unknown): value is AppearanceMode {
  return value === "auto" || value === "light" || value === "dark";
}

export function loadAppearance(): AppearanceMode {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    return isAppearanceMode(raw) ? raw : "auto";
  } catch {
    return "auto";
  }
}

export function saveAppearance(mode: AppearanceMode): void {
  localStorage.setItem(APPEARANCE_STORAGE_KEY, mode);
}

export function resolvedDark(mode: AppearanceMode): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function applyAppearance(mode: AppearanceMode): void {
  const dark = resolvedDark(mode);
  const root = document.documentElement;
  root.setAttribute("data-theme", mode);
  root.style.colorScheme = mode === "auto" ? "light dark" : mode;

  const color = dark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", color);
    meta.removeAttribute("media");
  });

  let theme = document.querySelector('meta[name="theme-color"]:not([media])');
  if (!theme) {
    theme = document.createElement("meta");
    theme.setAttribute("name", "theme-color");
    document.head.appendChild(theme);
  }
  theme.setAttribute("content", color);

  const status = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (status) status.setAttribute("content", dark ? "black" : "default");
}

export const APPEARANCE_BOOTSTRAP = `(function(){try{var k=${JSON.stringify(APPEARANCE_STORAGE_KEY)};var t=localStorage.getItem(k)||"auto";if(t!=="light"&&t!=="dark")t="auto";var d=t==="dark"||(t==="auto"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.setAttribute("data-theme",t);r.style.colorScheme=t==="auto"?"light dark":t;var c=d?"${DARK_THEME_COLOR}":"${LIGHT_THEME_COLOR}";document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute("content",c);m.removeAttribute("media");});var s=document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');if(s)s.setAttribute("content",d?"black":"default");}catch(e){}})();`;
