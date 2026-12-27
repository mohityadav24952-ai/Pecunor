import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/geist-mono/index.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Header } from "@/components/Header";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: { default: BRAND, template: `%s | ${BRAND}` },
  description: "Graph-based money laundering detection on synthetic data. A student portfolio project.",
};

export const viewport: Viewport = { themeColor: "#080d16", colorScheme: "dark" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <Header />
        <p className="data-note">
          <span className="wide">Student project. Every account and payment here is synthetic. No real bank data is used.</span>
        </p>
        <main id="content" className="wide">{children}</main>
      </body>
    </html>
  );
}
