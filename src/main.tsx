import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { installKeyboardInset, installPhoneMode } from "@cortex/ui";
import "@cortex/ui/styles.css";
import "./music.css";
import "@cortex/ui/phone.css";
import "./audium.css";
import { queryClient } from "./lib/data";
import { DialogProvider } from "./lib/Dialog";
import { RouterProvider } from "./lib/router";
import { App } from "./shell";
import { ThemeApplier } from "./theme";

installPhoneMode();
installKeyboardInset();
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider><DialogProvider><ThemeApplier /><App /></DialogProvider></RouterProvider>
  </QueryClientProvider>,
);
// Offline start needs https (or localhost); over plain http the app works without it.
if (import.meta.env.PROD && window.isSecureContext) navigator.serviceWorker?.register("/sw.js").catch(() => {});
