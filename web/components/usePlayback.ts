"use client";

import { useEffect, useState } from "react";

const MOVE_MS = 700;
const REST_MS = 180;

export const motionAllowed = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches;

/**
 * Replay payments one by one. Each payment has two ticks: it moves, then it rests.
 * With reduced motion the replay still works, but payments appear without movement.
 */
export function usePlayback(count: number, autoplay: boolean) {
  const [auto] = useState(() => autoplay && motionAllowed());
  const [tick, setTick] = useState(auto ? 0 : count * 2);
  const [playing, setPlaying] = useState(auto);
  const running = playing && tick < count * 2;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setTick((t) => t + 1), tick % 2 ? MOVE_MS : REST_MS);
    return () => clearTimeout(timer);
  }, [running, tick]);

  return {
    /** Number of visible payments. */
    shown: Math.ceil(tick / 2),
    /** Position of the payment that is moving now. */
    moving: tick % 2 ? (tick - 1) / 2 : null,
    playing: running,
    toggle: () => {
      if (!running && tick >= count * 2) setTick(0);
      setPlaying(!running);
    },
    seek: (n: number) => {
      setPlaying(false);
      setTick(n * 2);
    },
  };
}
