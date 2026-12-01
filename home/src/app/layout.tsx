import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import { Shell } from "@/components/shell/Shell";
import { DARK_PAPER, DARK_QUERY, LIGHT_PAPER } from "@/lib/paper";
import { previewImage } from "@/lib/previews";
import "./globals.css";

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-plex-mono",
  display: "swap",
  weight: ["400", "700"]
});

/** The site's own link preview, for `/` and any page without one: its title block, drawn large. */
const HOME_PREVIEW = previewImage("", "kj.home: Sketches and Genuary Days, each a sheet of one drawing set");

export const metadata: Metadata = {
  metadataBase: new URL("https://www.forritun.dev"),
  title: {
    default: "kj.home",
    template: "%s | kj.home"
  },
  description:
    "Creative coding portfolio of Kjartan Einarsson — interactive Three.js visualizations, math and physics simulations, and audio experiments.",
  icons: {
    icon: "/favicon.ico"
  },
  openGraph: {
    title: "kj.home",
    description: "Creative coding portfolio of Kjartan Einarsson — interactive visualizations and experiments.",
    url: "https://www.forritun.dev",
    siteName: "kj.home",
    type: "website",
    locale: "en_US",
    images: [HOME_PREVIEW]
  },
  twitter: {
    card: "summary_large_image",
    title: "kj.home",
    description: "Creative coding portfolio of Kjartan Einarsson — interactive visualizations and experiments.",
    images: [HOME_PREVIEW]
  },
  robots: {
    index: true,
    follow: true
  }
};

// The browser's own surfaces (its toolbar on phones, the page before the stylesheet loads) follow the Paper.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: LIGHT_PAPER.paper },
    { media: DARK_QUERY, color: DARK_PAPER.paper }
  ],
  colorScheme: "light dark"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={plexMono.variable}>
      <body>
        <Shell>{children}</Shell>
        <Analytics />
      </body>
    </html>
  );
}
