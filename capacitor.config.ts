import type { CapacitorConfig } from "@capacitor/cli";

// The Android app: the static website in out/ (npm run build) packed inside a native shell.
// appId is the app's permanent ID on Google Play. It can still be changed until the first upload.
const config: CapacitorConfig = {
  appId: "in.tendnest.app",
  appName: "TendNest",
  webDir: "out",
  android: {
    // The app talks to the API over https only.
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      // The layout already uses viewport-fit=cover and env(safe-area-inset-*) (see app/layout.tsx and globals.css).
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
    },
  },
};

export default config;
