import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { powerApps } from "@microsoft/power-apps-vite/plugin"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), powerApps()],
  build: {
    // Inline text webfonts (Outfit/Inter/JetBrains Mono) as data: URIs so there
    // is no separate font request for the Power Apps host to mishandle.
    // (Icons no longer use a webfont at all — see main.tsx.)
    assetsInlineLimit: (filePath) => (filePath.endsWith('.woff2') ? true : undefined),
  },
});
