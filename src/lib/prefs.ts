import type { ThemePrefs } from "@cortex/ui";
import { createStore, readJson, useStore, writeJson } from "./store";

export interface Prefs {
  theme: ThemePrefs;
  /** original: as stored (converted only when this browser can't play it); a number: MP3 at that bitrate. */
  quality: "original" | "320" | "192" | "128";
  downloadQuality: "original" | "320" | "192" | "128";
  autoplay: boolean;
  preload: boolean;
  /** Seconds; ignored where the browser won't let pages set volume (iOS). */
  crossfade: number;
  replayGain: "off" | "track" | "album";
  eq: number[] | null;
  scrobble: boolean;
  grid: "grid" | "list";
}
const DEFAULTS: Prefs = {
  theme: { themeId: "dark" }, quality: "original", downloadQuality: "original", autoplay: true, preload: true, crossfade: 0,
  replayGain: "off", eq: null, scrobble: true, grid: "grid",
};
const store = createStore<Prefs>({ ...DEFAULTS, ...readJson<Partial<Prefs>>("audium.prefs", {}) });
export const getPrefs = store.get;
export const onPrefs = store.subscribe;
export const setPrefs = (p: Partial<Prefs>) => { store.set(p); writeJson("audium.prefs", store.get()); };
export const usePrefs = () => useStore(store, (s) => s);
