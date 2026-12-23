import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./globals.css";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: { default: "MuleTrace", template: "%s | MuleTrace" },
  description: "Graph-based money laundering detection on synthetic data. A student portfolio project.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#content">
          Skip to content
        </a>
        <Header />
        <div className="data-note">
          <p>Student project. Every account and payment here is synthetic. No real bank data is used.</p>
        </div>
        <main id="content">{children}</main>
      </body>
    </html>
  );
}
