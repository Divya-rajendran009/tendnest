import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "TendNest — Home help, close to home",
  description:
    "Book verified home help now or for later, or name any small task and your price with Help Nearby.",
};

// "cover" lets the floating menu sit above the phone's home bar (see env(safe-area-inset-bottom) in globals.css).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
