"use client";

import { useEffect, useState } from "react";

type State<T> = { key: string; data?: T; error?: string };

/** Load data when `key` changes. An answer that arrives for an old key is ignored. */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ key });
  useEffect(() => {
    let active = true;
    load().then(
      (data) => active && setState({ key, data }),
      (e: unknown) => active && setState({ key, error: e instanceof Error ? e.message : "Loading failed." }),
    );
    return () => {
      active = false;
    };
    // `load` is a new function on every render, so only the key decides when to load again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = state.key === key ? state : { key };
  return { ...current, set: (data: T) => setState({ key, data }) } as State<T> & { set: (data: T) => void };
}
