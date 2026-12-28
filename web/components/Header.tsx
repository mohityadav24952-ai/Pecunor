"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ThemeButton } from "@/components/ThemeButton";
import { BRAND } from "@/lib/brand";

/** Address, name and the drawing that phones show above the name. The first two are the work itself. The others explain it, so they stand apart on the right. */
const PAGES = [
  ["/cases", "Cases", "M3 7h18v12H3zM8 7V4h8v3"],
  ["/tour", "Tour", "M5 19c8 0 0-12 14-14M5 19h.01M19 5h.01"],
  ["/results", "Model results", "M4 20V11M10 20V5M16 20v-7M21 20H2"],
  ["/how-it-works", "How it works", "M12 17v-5M12 8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0"],
] as const;

export function Header() {
  const path = usePathname();
  const current = path === "/case" ? "/cases" : path;
  return (
    <header className="header">
      <div className="wide header-inner">
        <Link className="brand" href="/">
          {/* One stream goes underground, splits and comes back: the shape of laundering. */}
          <svg width="28" height="20" viewBox="0 0 30 22" aria-hidden="true">
            <path d="M3 11C10 11 9 3.5 15 3.5S20 11 27 11M3 11C10 11 9 18.5 15 18.5S20 11 27 11" />
            <circle cx="3" cy="11" r="3" /><circle cx="27" cy="11" r="3" />
          </svg>
          {BRAND}
        </Link>
        <nav aria-label="Main">
          {PAGES.map(([href, name, icon]) => (
            <Link key={href} href={href} className={href === "/results" ? "aside" : undefined} aria-current={current === href ? "page" : undefined}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
              {name}
            </Link>
          ))}
        </nav>
        <ThemeButton />
      </div>
    </header>
  );
}
