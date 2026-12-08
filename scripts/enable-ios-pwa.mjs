import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

const root = process.cwd();
const at = (file) => resolve(root, file);
const read = (file) => readFileSync(at(file), "utf8");
const pending = new Map();
function fail(message) { throw new Error(message); }
function add(file, contents) {
  if (existsSync(at(file))) {
    if (read(file).replace(/\r\n/g, "\n") !== contents)
      fail(`${file} already exists with different contents. Review it manually.`);
  } else pending.set(file, contents);
}

const moduleSource = `import { Capacitor } from "@capacitor/core";
import "./ios-pwa.css";

/** CSS shell only: native APIs still use Capacitor's real platform detection. */
export function applyInstalledWebAppMode() {
  if (Capacitor.isNativePlatform()) return;
  const iosNavigator = window.navigator as Navigator & { standalone?: boolean };
  const installed =
    window.matchMedia("(display-mode: standalone)").matches ||
    iosNavigator.standalone === true;
  if (installed) {
    // Reuse the existing mobile shell; pwa-app marks web-only overrides.
    document.documentElement.classList.add("native-app", "pwa-app");
  }
}
`;
const cssSource = `/* Standalone web app only. Browser and Capacitor layouts remain unchanged. */
html.pwa-app #root {
  width: 100%;
  max-width: none;
  box-shadow: none;
}
html.pwa-app .bottomnav,
html.pwa-app .fab-wrap {
  width: 100%;
  max-width: none;
}
html.pwa-app .bottomnav {
  padding-left: max(2px, env(safe-area-inset-left));
  padding-right: max(2px, env(safe-area-inset-right));
  padding-bottom: env(safe-area-inset-bottom);
}
html.pwa-app .fab-wrap {
  padding-right: max(16px, env(safe-area-inset-right));
}
html.pwa-app input:not([type="checkbox"]):not([type="radio"]),
html.pwa-app select,
html.pwa-app textarea {
  font-size: max(16px, 1em);
}
`;

try {
  const pkg = JSON.parse(read("package.json"));
  if (pkg.name !== "paintracker" || !pkg.devDependencies?.["vite-plugin-pwa"] ||
      !pkg.dependencies?.["@capacitor/core"])
    fail("Expected the PainTracker root with its existing Capacitor/PWA dependencies.");
  for (const file of ["public/apple-touch-icon-180x180.png", "public/pwa-192x192.png",
    "public/pwa-512x512.png", "public/maskable-icon-512x512.png", "public/_headers"])
    if (!existsSync(at(file))) fail(`Missing existing asset: ${file}`);
  const html = read("index.html");
  if (!html.includes("viewport-fit=cover") || !html.includes("apple-touch-icon"))
    fail("Unexpected index.html: check existing iOS viewport/icon tags.");
  const mainFile = "src/main.tsx";
  const main = read(mainFile);
  let nextMain = main;
  const nl = main.includes("\r\n") ? "\r\n" : "\n";
  const importLine = 'import { applyInstalledWebAppMode } from "./styles/iosPwa";';
  const callLine = "applyInstalledWebAppMode();";
  if (!main.includes(importLine) && !main.includes(callLine)) {
    const anchor = /^applyTheme\(\);[^\r\n]*/gm;
    if ([...main.matchAll(anchor)].length !== 1)
      fail("Cannot locate the existing applyTheme() startup call safely.");
    nextMain = main.replace(anchor, (line) => callLine + nl + line);
    // Keep the static import with the other imports (and after the mobile CSS).
    const themeImport = /^import \{ applyTheme \} from ["']\.\/styles\/useTheme["'];[ \t]*$/gm;
    const normalized = nextMain.replace(/\r\n/g, "\n");
    if ([...normalized.matchAll(themeImport)].length !== 1)
      fail("Cannot locate the existing applyTheme import safely.");
    nextMain = normalized.replace(themeImport, (line) => line + "\n" + importLine);
    if (nl === "\r\n") nextMain = nextMain.replace(/\n/g, "\r\n");
  } else if (!main.includes(importLine) || !main.includes(callLine)) {
    fail("Partial PWA startup edit detected; review src/main.tsx manually.");
  }
  if (nextMain !== main) pending.set(mainFile, nextMain);

  const viteFile = "vite.config.ts";
  const vite = read(viteFile);
  if (!/disable:\s*mode\s*===\s*['"]capacitor['"]/.test(vite) ||
      !/handler:\s*['"]NetworkOnly['"]/.test(vite) ||
      !/\.supabase\.co/.test(vite))
    fail("Unexpected PWA build/cache config. Preserve the native disable flag and Supabase NetworkOnly policy.");
  const strategy = /registerType:\s*(['"])(autoUpdate|prompt)\1/g;
  if ([...vite.matchAll(strategy)].length !== 1)
    fail("Cannot locate a unique existing PWA update strategy.");
  const nextVite = vite.replace(strategy, (_, quote) => `registerType: ${quote}prompt${quote}`);
  if (nextVite !== vite) pending.set(viteFile, nextVite);

  add("src/styles/iosPwa.ts", moduleSource);
  add("src/styles/ios-pwa.css", cssSource);
  // All checks complete before any files are written.
  for (const [file, contents] of pending) {
    mkdirSync(dirname(at(file)), { recursive: true });
    writeFileSync(at(file), contents, "utf8");
    console.log(`Updated ${file}`);
  }
  console.log(pending.size ? "PWA upgrade applied. Review git diff, then npm run build." :
    "PWA upgrade already applied; no changes needed.");
} catch (error) {
  console.error("PWA upgrade stopped:", error.message);
  process.exitCode = 1;
}
