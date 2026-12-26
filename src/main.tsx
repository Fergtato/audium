import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { DialogProvider, installKeyboardInset, installPhoneMode } from "hexium";
import "hexium/styles.css";
import "hexium/shell.css";
import "hexium/media.css";
import "hexium/phone.css";
import "./audium.css";
import { queryClient } from "./lib/data";
import { RouterProvider } from "./lib/router";
import { App } from "./shell";

installPhoneMode();
installKeyboardInset();
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider><DialogProvider><App /></DialogProvider></RouterProvider>
  </QueryClientProvider>,
);
// Offline start needs https (or localhost); over plain http the app works without it.
if (import.meta.env.PROD && window.isSecureContext) navigator.serviceWorker?.register("/sw.js").catch(() => {});
