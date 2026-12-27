"use client";

import { useSyncExternalStore } from "react";

export type Connection = "connecting" | "live" | "offline";

// The header is outside the pages, so the last answer of the server is kept here for both.
let value: Connection = "connecting";
const listeners = new Set<() => void>();

export function report(next: Connection) {
  if (next === value) return;
  value = next;
  listeners.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

export const useConnection = () => useSyncExternalStore(subscribe, () => value, () => "connecting" as const);
