import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import { Shell } from "@/components/shell/Shell";
import "./globals.css";

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-plex-mono",
  display: "swap",
  weight: ["400", "700"]
});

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
    locale: "en_US"
  },
  twitter: {
    card: "summary_large_image",
    title: "kj.home",
    description: "Creative coding portfolio of Kjartan Einarsson — interactive visualizations and experiments."
  },
  robots: {
    index: true,
    follow: true
  }
};

export const viewport: Viewport = {
  themeColor: "#d8c3a0",
  colorScheme: "light"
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
