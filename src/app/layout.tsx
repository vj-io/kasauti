import type { Metadata, Viewport } from "next";
import { Alfa_Slab_One, Jost, Noto_Sans_Devanagari, Noto_Sans_Kannada } from "next/font/google";
import "./globals.css";

const alfa = Alfa_Slab_One({ variable: "--font-alfa", weight: "400", subsets: ["latin"], display: "swap" });
const jost = Jost({ variable: "--font-jost", subsets: ["latin"], display: "swap" });
// Indic faces load only when a Hindi or Kannada glyph is drawn (no preload).
const deva = Noto_Sans_Devanagari({ variable: "--font-deva", subsets: ["devanagari"], weight: ["500", "700"], preload: false });
const knda = Noto_Sans_Kannada({ variable: "--font-knda", subsets: ["kannada"], weight: ["500", "700"], preload: false });

export const metadata: Metadata = {
  title: { default: "Kasauti", template: "%s · Kasauti" },
  description: "Physics, not guesswork. Fake-gold screening on the jeweller's own scale, and a signed gold record a lender can trust.",
  applicationName: "Kasauti",
  appleWebApp: { capable: true, title: "Kasauti", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#f4ead5",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${alfa.variable} ${jost.variable} ${deva.variable} ${knda.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
