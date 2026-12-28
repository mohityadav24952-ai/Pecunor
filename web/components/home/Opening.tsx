"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useState, useSyncExternalStore } from "react";

import { StoryMap } from "@/components/home/StoryMap";
import { motionAllowed } from "@/components/usePlayback";
import { BRAND } from "@/lib/brand";
import { type Story, tellStory } from "@/lib/story";
import type { CaseDetails } from "@/lib/types";

const STEP_MS = 4600;
const NARROW = "(max-width: 760px)";

const watchWidth = (change: () => void) => {
  const query = window.matchMedia?.(NARROW);
  query?.addEventListener("change", change);
  return () => query?.removeEventListener("change", change);
};
const useNarrow = () => useSyncExternalStore(watchWidth, () => !!window.matchMedia?.(NARROW).matches, () => false);

/** The story plays once by itself. Without motion, it starts with the whole picture. */
function useSteps(count: number) {
  const [at, setAt] = useState(() => (motionAllowed() ? 0 : count - 1));
  const [playing, setPlaying] = useState(motionAllowed);
  const last = at === count - 1;
  useEffect(() => {
    if (!playing || last) return;
    const timer = setTimeout(() => setAt(at + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, last, at]);
  return {
    at, playing: playing && !last,
    choose: (step: number) => { setPlaying(false); setAt(step); },
    toggle: () => {
      if (last) setAt(0);
      setPlaying(last || !playing);
    },
  };
}

function Stage({ story, left }: { story: Story; left: number }) {
  const { at, playing, choose, toggle } = useSteps(story.chapters.length);
  const narrow = useNarrow();
  return (
    <>
      <div className="stage"><StoryMap story={story} at={at} narrow={narrow} /></div>
      <div className="chapters-area">
        <ol className="chapters" style={{ "--step": `${STEP_MS}ms` } as CSSProperties}>
          {story.chapters.map((c, i) => (
            <li key={c.title} className={i < at ? "past" : i === at ? `now${playing ? " playing" : ""}` : undefined}>
              <button aria-current={i === at ? "step" : undefined} onClick={() => choose(i)}>
                <span className="chapter-bar" aria-hidden="true"><i /></span>
                <strong>{c.title}</strong>
                <span>{c.text}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="story-foot">
          <button onClick={toggle}>
            <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
              <path d={playing ? "M2 1h3.5v12H2zM8.5 1H12v12H8.5z" : "M2.5 0.8 13 7 2.5 13.2z"} fill="currentColor" />
            </svg>
            {playing ? "Pause" : "Play the story"}
          </button>
          {left > 0 && <p className="quiet small">The case has {left} more {left === 1 ? "payment that was" : "payments that were"} not flagged, left out here.</p>}
        </div>
      </div>
    </>
  );
}

/** What the product is, and one real case that tells its own story. */
export function Opening({ id, example }: { id: string; example?: CaseDetails }) {
  const story = example ? tellStory(example) : null;
  return (
    <div className="band opening">
      <div className="intro">
        <h1>See how suspicious money moves</h1>
        <p>
          Criminals hide money by passing it through many accounts. {BRAND} finds these paths, shows them as one picture and explains why each
          payment was flagged.
        </p>
        <div className="actions">
          <Link className="button primary" href={`/case?id=${id}`}>Investigate this case</Link>
          <Link className="button plain" href="/tour">Take the tour</Link>
        </div>
      </div>
      {story && example ? <Stage story={story} left={example.transactions.length - story.payments.length} /> : <div className="stage" />}
    </div>
  );
}
