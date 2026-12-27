"use client";

import { useEffect, useState } from "react";

import { type Connection, report } from "@/components/connection";
import { ApiError, type Loaded } from "@/lib/api";

export type { Connection };
type State<T> = { key: string; loaded?: Loaded<T>; error?: string; connection: Connection };

/**
 * Show the built-in copy at once and switch to live data when the server answers.
 * The page keeps the same parts in the same places, so the switch does not move anything.
 */
export function useLive<T>(key: string, demo: () => Promise<T>, live: () => Promise<T>) {
  const start: State<T> = { key, connection: "connecting" };
  const [state, setState] = useState(start);
  useEffect(() => {
    let active = true;
    const update = (change: (old: State<T>) => State<T>) =>
      active && setState((old) => change(old.key === key ? old : { key, connection: "connecting" }));
    demo().then(
      (data) => update((old) => (old.loaded?.origin === "live" ? old : { ...old, loaded: { data, origin: "demo" }, error: undefined })),
      (e: unknown) => update((old) => (old.loaded ? old : { ...old, error: e instanceof Error ? e.message : "Loading failed." })),
    );
    live().then(
      (data) => {
        report("live");
        update(() => ({ key, loaded: { data, origin: "live" }, connection: "live" }));
      },
      (e: unknown) => {
        // "Not found" is also an answer: the server is awake.
        report(e instanceof ApiError && e.status >= 400 && e.status < 500 ? "live" : "offline");
        update((old) => ({ ...old, connection: "offline" }));
      },
    );
    return () => {
      active = false;
    };
    // The two loaders are new functions on every render, so only the key decides when to load again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = state.key === key ? state : start;
  return { ...current, set: (data: T) => setState({ key, loaded: { data, origin: "live" }, connection: "live" }) };
}
