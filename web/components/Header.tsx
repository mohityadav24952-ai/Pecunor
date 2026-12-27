"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { report, useConnection } from "@/components/connection";
import { checkServer } from "@/lib/api";
import { BRAND } from "@/lib/brand";

const PAGES = [
  ["/", "Cases"],
  ["/tour", "Tour"],
  ["/results", "Model results"],
  ["/how-it-works", "How it works"],
] as const;

const SERVER = { connecting: "Connecting", live: "Live server", offline: "Saved demo data" };

export function Header() {
  const server = useConnection();
  useEffect(() => {
    checkServer().then(() => report("live"), () => report("offline"));
  }, []);
  const path = usePathname();
  const current = path.startsWith("/case") ? "/" : path;
  return (
    <header className="header">
      <div className="wide header-inner">
        <Link className="brand" href="/">
          {/* One stream goes underground, splits and comes back: the shape of laundering. */}
          <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden="true">
            <path d="M3 11C10 11 9 3.5 15 3.5S20 11 27 11M3 11C10 11 9 18.5 15 18.5S20 11 27 11" />
            <circle cx="3" cy="11" r="3" /><circle cx="27" cy="11" r="3" />
          </svg>
          {BRAND}
        </Link>
        <nav aria-label="Main">
          {PAGES.map(([href, name]) => (
            <Link key={href} href={href} aria-current={current === href ? "page" : undefined}>{name}</Link>
          ))}
        </nav>
        <p className={`server ${server}`}>{SERVER[server]}</p>
      </div>
    </header>
  );
}
