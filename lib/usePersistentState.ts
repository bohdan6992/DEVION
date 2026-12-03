"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

/**
 * useState that survives a page reload (localStorage), for toolbar settings.
 *
 * Added 2026-12-02 for the Spectr pages, whose filters lived in plain useState and reset on every
 * reload. A stored value is only used when it has the same shape as the default (same typeof,
 * Set stays Set, array stays array) - a key whose meaning changed between builds falls back to the
 * default instead of feeding a wrong type into the page. Sets are stored as arrays.
 */

type Stored = { v: unknown; set?: true };

function sameShape(a: unknown, b: unknown): boolean {
  if (a instanceof Set || b instanceof Set) return a instanceof Set && b instanceof Set;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b);
  if (a === null || b === null) return a === b || typeof (a ?? b) !== "object";
  return typeof a === typeof b;
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw) as Stored;
    const value = parsed?.set ? new Set(Array.isArray(parsed.v) ? parsed.v : []) : parsed?.v;
    // Strings are also checked against the default being a string literal union only by type -
    // the page's own pick/validation still applies wherever it had one.
    return sameShape(value, fallback) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

export function usePersistentState<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const fallback = typeof initial === "function" ? (initial as () => T)() : initial;
    return read(key, fallback);
  });

  const first = useRef(true);
  useEffect(() => {
    // The first render only READ the value; writing it straight back would be noise.
    if (first.current) { first.current = false; return; }
    const t = window.setTimeout(() => {
      try {
        const stored: Stored = value instanceof Set ? { v: [...value], set: true } : { v: value };
        window.localStorage.setItem(key, JSON.stringify(stored));
      } catch { /* private mode / quota: the setting just does not persist */ }
    }, 250);
    return () => window.clearTimeout(t);
  }, [key, value]);

  return [value, setValue];
}
