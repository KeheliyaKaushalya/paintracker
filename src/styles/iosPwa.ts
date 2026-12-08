import { Capacitor } from "@capacitor/core";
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
