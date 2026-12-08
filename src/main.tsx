import "@fontsource/source-serif-4/600.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/mobile-app.css";
import { Capacitor } from "@capacitor/core";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./app/App";
import { ToastProvider } from "./shared/components/Toast";
import { AuthProvider } from "./features/auth/AuthProvider";
import { queryClient } from "./app/queryClient";
import { applyTheme } from "./styles/useTheme";
import { applyInstalledWebAppMode } from "./styles/iosPwa";

// Configure the layout for native and installed web applications.
if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add("native-app");
} else {
  applyInstalledWebAppMode();
}

// Apply the theme before the first paint.
applyTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
