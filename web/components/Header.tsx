"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ThemeButton } from "@/components/ThemeButton";
import { BRAND } from "@/lib/brand";

/** The first two are the work itself. The others explain it, so they stand apart on the right. */
const PAGES = [
  ["/cases", "Cases"],
  ["/tour", "Tour"],
  ["/results", "Model results"],
  ["/how-it-works", "How it works"],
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
          {PAGES.map(([href, name]) => (
            <Link key={href} href={href} className={href === "/results" ? "aside" : undefined} aria-current={current === href ? "page" : undefined}>{name}</Link>
          ))}
        </nav>
        <ThemeButton />
      </div>
    </header>
  );
}
