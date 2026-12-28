"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { StoryMap } from "@/components/home/StoryMap";
import { motionAllowed } from "@/components/usePlayback";
import { BRAND } from "@/lib/brand";
import { tellStory } from "@/lib/story";
import type { CaseDetails } from "@/lib/types";

const NARROW = "(max-width: 960px)";

const watchWidth = (change: () => void) => {
  const query = window.matchMedia?.(NARROW);
  query?.addEventListener("change", change);
  return () => query?.removeEventListener("change", change);
};
const useNarrow = () => useSyncExternalStore(watchWidth, () => !!window.matchMedia?.(NARROW).matches, () => false);

/** The part of the story that is at reading height, and if the story is on screen at all. */
function useReading(ready: boolean, narrow: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    if (!ready || !box.current || typeof IntersectionObserver === "undefined") return;
    const parts = [...box.current.querySelectorAll<HTMLElement>("[data-part]")];
    // On a phone the picture covers the upper half, so the words are read lower on the screen.
    const reading = new IntersectionObserver((entries) => {
      const seen = entries.find((e) => e.isIntersecting);
      if (seen) setAt(Number((seen.target as HTMLElement).dataset.part));
    }, { rootMargin: narrow ? "-72% 0px -27% 0px" : "-52% 0px -47% 0px" });
    parts.forEach((p) => reading.observe(p));
    const whole = new IntersectionObserver(([e]) => e && setOnScreen(e.isIntersecting));
    whole.observe(box.current);
    return () => { reading.disconnect(); whole.disconnect(); };
  }, [ready, narrow]);
  const go = (part: number) => {
    setAt(part);
    box.current?.querySelector(`[data-part="${part}"]`)?.scrollIntoView?.({ behavior: motionAllowed() ? "smooth" : "auto", block: narrow ? "end" : "center" });
  };
  return { box, at, onScreen, go };
}

/** What the product is, and one real case that tells its own story while the visitor scrolls. */
export function Opening({ id, example }: { id: string; example?: CaseDetails }) {
  const story = example ? tellStory(example) : null;
  const narrow = useNarrow();
  const { box, at, onScreen, go } = useReading(!!story, narrow);
  const [still, setStill] = useState(false);
  const left = story && example ? example.transactions.length - story.payments.length : 0;
  return (
    <div className="band opening" ref={box}>
      <div className="intro" data-part="0">
        <div>
          <h1>See how suspicious money moves</h1>
          <p>
            One payment can look ordinary. Together, connected payments can show a suspicious pattern. {BRAND} follows the trail, explains the
            risk and helps a person check the evidence.
          </p>
          <div className="actions">
            <Link className="button primary" href={`/case?id=${id}`}>Explore a case</Link>
            <Link className="button" href="/tour">Take the tour</Link>
          </div>
        </div>
      </div>
      <div className="stage">
        {story && (
          <>
            <StoryMap id={id} story={story} at={at} narrow={narrow} alive={onScreen && !still} />
            <div className="stage-foot">
              <ol className="rail">
                {story.chapters.map((c, i) => (
                  <li key={c.title} className={i + 1 < at ? "past" : undefined}>
                    <button aria-current={i + 1 === at ? "step" : undefined} onClick={() => go(i + 1)}>{c.title}</button>
                  </li>
                ))}
              </ol>
              <button className="still" onClick={() => setStill(!still)} aria-label={still ? "Play the movement" : "Pause the movement"}>{still ? "Play" : "Pause"}</button>
            </div>
          </>
        )}
      </div>
      {story && (
        <ol className="chapters">
          {story.chapters.map((c, i) => (
            <li key={c.title} className={`chapter${i + 1 === at ? " now" : ""}`} data-part={i + 1}>
              <div>
                <span className="step">Step {i + 1} of {story.chapters.length}</span>
                <h2>{c.title}</h2>
                <p>{c.text}</p>
                {i === story.chapters.length - 1 && (
                  <>
                    {left > 0 && <p className="small">The case has {left} more {left === 1 ? "payment that was" : "payments that were"} not flagged, left out here.</p>}
                    <div className="actions"><Link className="button primary" href={`/case?id=${id}`}>Open case {id}</Link></div>
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
