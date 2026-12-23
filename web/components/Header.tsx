"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  ["/", "Alerts"],
  ["/results", "Model results"],
  ["/how-it-works", "How it works"],
] as const;

export function Header() {
  const path = usePathname();
  const current = path.startsWith("/case") ? "/" : path;
  return (
    <header className="header">
      <div className="header-inner">
        <Link className="brand" href="/">
          MuleTrace
        </Link>
        <nav aria-label="Main">
          {PAGES.map(([href, name]) => (
            <Link key={href} href={href} aria-current={current === href ? "page" : undefined}>
              {name}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
