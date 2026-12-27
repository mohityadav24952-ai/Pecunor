"use client";

import { useEffect, useRef, useState } from "react";

/**
 * True after the element was on screen once, so a replay does not run while nobody can see it.
 * It stays false while the keyboard focus is inside: the replay starts with a new map, and the focus would be lost.
 */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !entry.target.contains(document.activeElement)) setSeen(true);
    }, { threshold: 0.4 });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return { ref, seen };
}
