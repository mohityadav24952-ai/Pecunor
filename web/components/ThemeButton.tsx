"use client";

import { useSyncExternalStore } from "react";

import { motionAllowed } from "@/components/usePlayback";

const CHANGED = "theme-changed";
const root = () => document.documentElement;

function subscribe(update: () => void) {
  window.addEventListener(CHANGED, update);
  return () => window.removeEventListener(CHANGED, update);
}

function apply(dark: boolean) {
  root().dataset.theme = dark ? "dark" : "light";
  try {
    localStorage.setItem("theme", root().dataset.theme!);
  } catch {
    // Private windows can refuse storage. The choice then lasts until the page is loaded again.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** The browser fades from one picture of the page to the other, if it can. */
function change(dark: boolean) {
  if (!document.startViewTransition || !motionAllowed()) return apply(dark);
  const fade = document.startViewTransition(() => apply(dark));
  // A page in the background can skip the fade. The colours have changed anyway, so this is not an error.
  for (const step of [fade.ready, fade.finished, fade.updateCallbackDone]) step.catch(() => {});
}

/** Changes between day and night colours. app/layout.tsx applies the saved choice before the page is drawn. */
export function ThemeButton() {
  const dark = useSyncExternalStore(subscribe, () => root().dataset.theme === "dark", () => true);
  return (
    <button className="theme" aria-label="Night mode" aria-pressed={dark} title={dark ? "Use day colours" : "Use night colours"} onClick={() => change(!dark)}>
      <svg className="moon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></svg>
      <svg className="sun" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" />
      </svg>
    </button>
  );
}
