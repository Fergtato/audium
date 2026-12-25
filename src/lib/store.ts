import { useSyncExternalStore } from "react";

export interface Store<T> { get: () => T; set: (p: Partial<T>) => void; subscribe: (l: () => void) => () => void }
export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const ls = new Set<() => void>();
  return {
    get: () => state,
    set: (p) => { state = { ...state, ...p }; ls.forEach((l) => l()); },
    subscribe: (l) => { ls.add(l); return () => { ls.delete(l); }; },
  };
}
/** Reads part of a store; `pick` must return something stable (a field, not a new object). */
export const useStore = <T extends object, R>(s: Store<T>, pick: (t: T) => R): R => useSyncExternalStore(s.subscribe, () => pick(s.get()));

export const readJson = <T,>(key: string, fallback: T): T => {
  try { const v = JSON.parse(localStorage.getItem(key) ?? "null"); return v ?? fallback; } catch { return fallback; }
};
export const writeJson = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
