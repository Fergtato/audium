import { api, getSession, type Song } from "./api";
import { seeded, shuffled, today } from "./format";
import { idb } from "./idb";
import { createStore, useStore } from "./store";

/*
 * Every song's details, kept on the device (IndexedDB) and refreshed in the
 * background. It powers the Songs page, mixes, stats and song radio without
 * asking the server each time.
 */
interface Lib { songs: Song[]; ready: boolean; loading: boolean; progress: number; at: number; stamp: string }
const store = createStore<Lib>({ songs: [], ready: false, loading: false, progress: 0, at: 0, stamp: "" });
export const useLibrary = () => useStore(store, (s) => s);
export const getSongs = () => store.get().songs;
const PAGE = 500;
const key = () => `library:${getSession()?.user}`;

export async function loadLibrary(force = false) {
  if (store.get().loading) return;
  store.set({ loading: true, progress: 0 });
  const mine = key();
  try {
    if (!store.get().ready) {
      const c = await idb.get<{ songs: Song[]; at: number; stamp: string }>("kv", mine).catch(() => undefined);
      if (c?.songs.length) store.set({ ...c, ready: true });
    }
    const st = await api.scanStatus().catch(() => null);
    const stamp = st ? `${st.count}:${st.lastScan}` : "";
    const cur = store.get();
    if (!force && cur.ready && cur.stamp === stamp && Date.now() - cur.at < 6 * 3600e3) return;
    const songs: Song[] = [];
    const seen = new Set<string>();
    for (let off = 0; ; off += PAGE) {
      const page = await api.songPage(off, PAGE);
      for (const s of page) if (!seen.has(s.id)) { seen.add(s.id); const { path, ...keep } = s; void path; songs.push(keep); }
      store.set({ progress: songs.length });
      if (page.length < PAGE) break;
    }
    if (key() !== mine) return; // signed out meanwhile
    const next = { songs, at: Date.now(), stamp };
    store.set({ ...next, ready: true });
    await idb.set("kv", mine, next).catch(() => {});
  } catch { /* offline: keep what's cached */ } finally { store.set({ loading: false }); }
}
export const resetLibrary = () => store.set({ songs: [], ready: false, loading: false, at: 0, stamp: "" });

/** Applies a local change (a like, a rating, a play) so lists match at once. */
export function patchSong(id: string, f: (s: Song) => Partial<Song>) {
  store.set({ songs: store.get().songs.map((s) => (s.id === id ? { ...s, ...f(s) } : s)) });
}

export const genresOf = (s: Song): string[] => (s.genres?.length ? s.genres.map((g) => g.name) : s.genre ? [s.genre] : []);

export interface Mix { id: string; name: string; about: string; songs: Song[]; icon: "sparkle" | "repeat" | "clock" | "bolt" | "heart" | "music" | "calendar" }

/** At most `n` songs from any one artist in a row's worth of picks, so mixes stay varied. */
function varied(songs: Song[], cap: number, n: number): Song[] {
  const c = new Map<string, number>();
  const out: Song[] = [];
  for (const s of songs) {
    const k = s.artistId ?? s.artist ?? "";
    const v = c.get(k) ?? 0;
    if (v >= cap) continue;
    c.set(k, v + 1);
    out.push(s);
    if (out.length >= n) break;
  }
  return out;
}

let mixCache: { key: string; mixes: Mix[] } | null = null;
export function buildMixes(songs: Song[]): Mix[] {
  const user = getSession()?.user ?? "";
  const ck = `${user}:${today()}:${songs.length}`;
  if (mixCache?.key === ck) return mixCache.mixes;
  if (songs.length < 10) return [];
  const rnd = seeded(`${user}${today()}`);
  const out: Mix[] = [];
  const played = songs.filter((s) => (s.playCount ?? 0) > 0);
  const ago = (d?: string) => (d ? (Date.now() - +new Date(d)) / 864e5 : Infinity);
  const add = (m: Mix, min = 8) => { if (m.songs.length >= min) out.push(m); };

  const hot = played.filter((s) => ago(s.played) < 45).sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0));
  add({ id: "on-repeat", name: "On repeat", about: "The songs you keep coming back to", icon: "repeat", songs: hot.slice(0, 30) });
  // daily mixes: your strongest genres, half favourites and half songs you haven't played
  const weight = new Map<string, number>();
  for (const s of songs) for (const g of genresOf(s)) weight.set(g, (weight.get(g) ?? 0) + 0.02 + (s.playCount ?? 0) + (s.starred ? 3 : 0));
  const top = [...weight].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  let n = 0;
  for (const g of top) {
    if (n >= 6) break;
    const pool = songs.filter((s) => genresOf(s).includes(g));
    if (pool.length < 8) continue;
    const known = shuffled(pool.filter((s) => s.playCount || s.starred), rnd);
    const fresh = shuffled(pool.filter((s) => !s.playCount && !s.starred), rnd);
    const picks = shuffled([...known.slice(0, 40), ...fresh.slice(0, Math.max(40, 80 - known.length))], rnd);
    const sel = varied(picks, Math.max(4, Math.ceil(50 / new Set(pool.map((s) => s.artist)).size)), 50);
    n++;
    const names = [...new Set(sel.map((s) => s.artist).filter(Boolean))].slice(0, 3);
    add({ id: `daily-${n}`, name: `${g} mix`, about: names.join(", "), icon: "sparkle", songs: sel });
  }
  add({ id: "discover", name: "Never played", about: "In your library, not yet heard", icon: "bolt", songs: varied(shuffled(songs.filter((s) => !s.playCount), rnd), 3, 50) });
  add({ id: "fresh", name: "New arrivals", about: "Added in the last month", icon: "calendar", songs: varied(songs.filter((s) => ago(s.created) < 30).sort((a, b) => (b.created ?? "").localeCompare(a.created ?? "")), 6, 60) });
  add({ id: "rewind", name: "Rewind", about: "Favourites you haven't played in months", icon: "clock", songs: varied(shuffled(played.filter((s) => (s.playCount! > 2 || s.starred) && ago(s.played) > 90), rnd), 4, 50) });
  const decades = new Map<number, Song[]>();
  for (const s of songs) if (s.year && s.year > 1900) { const d = Math.floor(s.year / 10) * 10; decades.set(d, [...(decades.get(d) ?? []), s]); }
  for (const [d, xs] of [...decades].sort((a, b) => b[1].length - a[1].length).slice(0, 4))
    add({ id: `decade-${d}`, name: `${d}s`, about: `From ${d} to ${d + 9}`, icon: "music", songs: varied(shuffled(xs, rnd), 5, 50) });
  mixCache = { key: ck, mixes: out };
  return out;
}

/** Songs like this one: Navidrome's agents when set up, else same artist, genre and era from the index. */
export async function radioFor(seed: Song, skip: Set<string> = new Set(), n = 30): Promise<Song[]> {
  const remote = await api.similar(seed.id, n * 2).catch(() => [] as Song[]);
  const out = remote.filter((s) => s.id !== seed.id && !skip.has(s.id));
  if (out.length >= 10) return out.slice(0, n);
  const g = new Set(genresOf(seed));
  const have = new Set(out.map((s) => s.id));
  const scored = getSongs()
    .filter((s) => s.id !== seed.id && !skip.has(s.id) && !have.has(s.id))
    .map((s) => ({
      s,
      v: (genresOf(s).some((x) => g.has(x)) ? 3 : 0) + (s.artistId && s.artistId === seed.artistId ? 1.5 : 0) + (seed.year && s.year ? Math.max(0, 1.5 - Math.abs(seed.year - s.year) / 8) : 0) + (s.starred ? 0.6 : 0) + Math.min(0.8, (s.playCount ?? 0) / 12) + Math.random() * 2,
    }))
    .filter((x) => x.v > 1.8)
    .sort((a, b) => b.v - a.v)
    .map((x) => x.s);
  return [...out, ...varied(scored, 5, n)].slice(0, n);
}
