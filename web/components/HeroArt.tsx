import Image from "next/image";
import type { CSSProperties } from "react";

/** Lines of the picture that money follows, in its own size of 960 x 540: path, start in seconds, flagged. */
const PATHS: [string, number, boolean][] = [
  ["M272 270C284 240 312 222 344 222", 0, true],
  ["M401 266C412 298 440 324 476 329", 0.7, true],
  ["M362 264C344 304 350 350 377 386", 1.1, true],
  ["M525 338C556 346 573 370 579 402", 0.3, false],
  ["M644 321L750 325", 0.9, false],
  ["M256 450C290 432 320 424 359 421", 0.5, false],
];

/** A drawing of the idea, not data. The real money trails are below it. */
export function HeroArt() {
  return (
    <div className="hero-art">
      <Image src="/images/pecunor-network-hero.webp" width={960} height={540} alt="" unoptimized loading="eager" fetchPriority="high" />
      <svg viewBox="0 0 960 540" aria-hidden="true">
        <circle className="ring" cx="383" cy="225" r="40" />
        <circle className="ring" cx="396" cy="423" r="38" />
        {PATHS.map(([d, wait, flagged]) => (
          <circle key={d} className={flagged ? "coin flagged" : "coin"} r="5"
            style={{ offsetPath: `path("${d}")`, "--wait": `${wait}s` } as CSSProperties} />
        ))}
      </svg>
      <span className="art-label" style={{ left: "4%", top: "71%" }}>Account network</span>
      <span className="art-label flag" style={{ left: "44%", top: "84%" }}>Flagged activity</span>
      <span className="art-label" style={{ left: "50%", top: "13%" }}>Transaction path</span>
    </div>
  );
}
