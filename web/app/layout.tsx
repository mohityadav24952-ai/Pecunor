import "@fontsource-variable/hanken-grotesk/index.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: { default: BRAND, template: `%s | ${BRAND}` },
  description: "Graph-based money laundering detection on synthetic data. A student portfolio project.",
};

export const viewport: Viewport = { themeColor: "#101722" };

/** Runs before the first paint, so a visitor with night mode never sees a white flash. */
const SAVED_THEME = `try{if(localStorage.getItem("theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    // The script changes the attribute before React starts, so React must not complain about the difference.
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SAVED_THEME }} />
      </head>
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <Header />
        <p className="data-note">
          <span className="wide">Student project. Every account and payment here is synthetic. No real bank data is used.</span>
        </p>
        <main id="content" className="wide">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
