import { api, CLIENT, coverUrl, streamUrl, type Song, type Station } from "../lib/api";
import { canPlay, isDownloaded, readAudio } from "../lib/downloads";
import { isIOS, shuffled } from "../lib/format";
import { patchSong, radioFor } from "../lib/library";
import { getPrefs, onPrefs } from "../lib/prefs";
import { createStore, readJson, useStore, writeJson } from "../lib/store";
import { toast } from "../lib/toast";

/*
 * Playback. Made for iOS first:
 * - One <audio> element does all the playing, and the next track's address is
 *   ready before the current one ends, so the `ended` handler can swap `src`
 *   and play in the same tick. iOS lets a locked phone go on to the next song
 *   only that way.
 * - A tap that has to fetch before it can play unlocks the element first, so
 *   the permission to make sound survives the wait. Only then: a stray tap
 *   must not stop what another app is playing.
 * - iOS ignores `volume` and suspends Web Audio in the background, so
 *   crossfade, levelling and the equaliser are off there.
 */

export interface QItem { uid: number; song: Song; /** Added by hand: plays before the rest of the list. */ queued?: boolean }
export interface Source { label: string; to?: string }
export interface PlayerState {
  queue: QItem[]; index: number; playing: boolean; loading: boolean; shuffle: boolean; repeat: "off" | "all" | "one";
  source: Source | null; volume: number; muted: boolean; rate: number; station: Station | null; sleep: { at: number | null; endOfTrack: boolean } | null;
}
const KEY = "audium.queue";
const saved = readJson<Partial<PlayerState> & { position?: number; savedAt?: number; user?: string }>(KEY, {});
let uid = Math.max(0, ...(saved.queue ?? []).map((q) => q.uid)) + 1;

const store = createStore<PlayerState>({
  queue: saved.queue ?? [], index: saved.queue?.length ? Math.min(saved.index ?? 0, saved.queue.length - 1) : -1, playing: false, loading: false,
  shuffle: saved.shuffle ?? false, repeat: saved.repeat ?? "off", source: saved.source ?? null, volume: saved.volume ?? 1, muted: false, rate: 1, station: null, sleep: null,
});
const clockStore = createStore({ pos: saved.position ?? 0, dur: 0, buffered: 0 });
export const usePlayer = <R,>(pick: (s: PlayerState) => R) => useStore(store, pick);
export const useClock = () => useStore(clockStore, (s) => s);
export const player = store.get;
export const currentSong = () => store.get().queue[store.get().index]?.song ?? null;
export const useCurrent = () => usePlayer((s) => (s.station ? null : s.queue[s.index]?.song ?? null));

/* ------------------------------------------------------------ elements */

const mk = () => {
  const a = new Audio();
  a.preload = "auto";
  a.setAttribute("playsinline", "");
  (a as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
  return a;
};
let cur = mk();
let alt: HTMLAudioElement | null = null;
/** False on iOS, where a page can't set volume. */
export const volumeWorks = (() => { if (isIOS) return false; const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; })();
// Play through the silent switch, like a music app (iOS 16.4+).
try { const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession; if (s) s.type = "playback"; } catch { /* not supported */ }

const SILENCE = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAAAA";
let unlocked = false;
let silent = false;
/** Called inside a tap, before waiting on anything: lets this element play once the wait is over. */
export function unlock() {
  if (unlocked) return;
  unlocked = true;
  if (cur.src) return;
  silent = true;
  cur.src = SILENCE;
  cur.play().catch(() => { unlocked = false; });
}

/* -------------------------------------------------------------- sources */

/** Seconds skipped at the start of a converted stream (they can't seek, so seeking restarts them further in). */
let offset = 0;
let forced: string | null = null; // a song that failed as stored, now being converted
let ready: { id: string; url: string; blob: boolean } | null = null;
let blobUrl: string | null = null;
let loadId = 0;
let errors = 0;

function format(s: Song): { format: string; bitRate?: number } {
  const q = getPrefs().quality;
  if (forced === s.id || (q === "original" && !canPlay(s))) return { format: "mp3", bitRate: 320 };
  if (q === "original" || (s.bitRate && s.bitRate <= Number(q) && canPlay(s))) return { format: "raw" };
  return { format: "mp3", bitRate: Number(q) };
}
const urlFor = (s: Song, at = 0) => streamUrl(s.id, { ...format(s), offset: at });

async function resolve(s: Song): Promise<{ url: string; blob: boolean }> {
  if (isDownloaded(s.id)) {
    const b = await readAudio(s.id).catch(() => undefined);
    if (b) return { url: URL.createObjectURL(b), blob: true };
  }
  return { url: urlFor(s), blob: false };
}
function dropReady() { if (ready?.blob) URL.revokeObjectURL(ready.url); ready = null; }

/** Gets the next track ready: its address straight away, its audio once the current one has loaded. */
let fetching: AbortController | null = null;
async function prepare() {
  const n = store.get().queue[nextIndex(true)]?.song;
  if (n && ready?.id === n.id) return;
  fetching?.abort();
  if (!n) return dropReady();
  dropReady();
  const r = await resolve(n);
  if (store.get().queue[nextIndex(true)]?.song.id !== n.id) { if (r.blob) URL.revokeObjectURL(r.url); return; }
  ready = { id: n.id, ...r };
}
async function preload() {
  const r = ready;
  if (!r || r.blob || fetching || !getPrefs().preload) return;
  const song = store.get().queue[nextIndex(true)]?.song;
  if (!song || song.id !== r.id || (song.size ?? 0) > 80e6) return;
  const c = (fetching = new AbortController());
  try {
    const res = await fetch(r.url, { signal: c.signal });
    if (!res.ok || !/^audio|octet/.test(res.headers.get("content-type") ?? "")) throw new Error();
    const b = await res.blob();
    if (ready === r && !c.signal.aborted) ready = { id: r.id, url: URL.createObjectURL(b), blob: true };
  } catch { /* it will stream instead */ } finally { if (fetching === c) fetching = null; }
}

/* ----------------------------------------------------- loudness and EQ */

const level = (s: Song | null) => {
  const mode = getPrefs().replayGain;
  const g = s?.replayGain;
  if (mode === "off" || !g) return 1;
  const db = mode === "album" ? (g.albumGain ?? g.trackGain) : (g.trackGain ?? g.albumGain);
  const peak = (mode === "album" ? g.albumPeak : g.trackPeak) || 1;
  return db === undefined ? 1 : Math.min(10 ** (db / 20), 1 / peak);
};
const vol = (s: Song | null) => { const st = store.get(); return st.muted ? 0 : Math.min(1, st.volume ** 2 * level(s)); };
const applyVolume = () => { if (volumeWorks && !fade) cur.volume = vol(currentSong()); };

export const EQ_BANDS = [60, 170, 350, 1000, 3500, 10000];
let ctx: AudioContext | null = null;
let bands: BiquadFilterNode[] = [];
const wired = new WeakSet<HTMLAudioElement>();
function wireEq() {
  const eq = getPrefs().eq;
  if (isIOS || (!eq && !ctx)) return;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      bands = EQ_BANDS.map((f, i) => { const b = ctx!.createBiquadFilter(); b.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking"; b.frequency.value = f; b.Q.value = 1; return b; });
      bands.reduce((a, b) => (a.connect(b), b)).connect(ctx.destination);
    }
    for (const el of [cur, alt]) if (el && !wired.has(el)) { wired.add(el); ctx.createMediaElementSource(el).connect(bands[0]); }
    bands.forEach((b, i) => { b.gain.value = eq?.[i] ?? 0; });
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* no Web Audio */ }
}
onPrefs(() => { applyVolume(); if (getPrefs().eq || ctx) wireEq(); });

/* ------------------------------------------------------------ crossfade */

let fade = 0;
function endFade() {
  if (!fade) return;
  clearInterval(fade); fade = 0;
  if (alt) { alt.pause(); alt.removeAttribute("src"); alt.load(); }
  applyVolume();
}
function crossfade(secs: number) {
  const s = store.get();
  const i = nextIndex(true);
  const n = s.queue[i];
  if (!n || !ready || ready.id !== n.song.id) return;
  const from = currentSong();
  alt ??= mk();
  bind(alt);
  const old = cur;
  cur = alt; alt = old;
  offset = 0;
  if (blobUrl) { const u = blobUrl; setTimeout(() => URL.revokeObjectURL(u), secs * 1000 + 2000); }
  blobUrl = ready.blob ? ready.url : null;
  cur.src = ready.url; ready = null;
  wireEq();
  cur.volume = 0;
  cur.playbackRate = s.rate;
  finishScrobble();
  store.set({ index: i });
  begin(n.song);
  cur.play().catch(() => {});
  const t0 = Date.now();
  fade = window.setInterval(() => {
    const p = Math.min(1, (Date.now() - t0) / (secs * 1000));
    cur.volume = vol(n.song) * Math.sin((p * Math.PI) / 2);
    old.volume = vol(from) * Math.cos((p * Math.PI) / 2);
    if (p >= 1) endFade();
  }, 40);
}

/* -------------------------------------------------------------- loading */

function load(i: number, play: boolean, at = 0) {
  const q = store.get().queue[i];
  if (!q) return;
  endFade();
  finishScrobble();
  const id = ++loadId;
  const song = q.song;
  store.set({ index: i, station: null, loading: play });
  clockStore.set({ pos: at, dur: song.duration, buffered: 0 });
  const go = (r: { url: string; blob: boolean }) => {
    if (id !== loadId) { if (r.blob) URL.revokeObjectURL(r.url); return; }
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = r.blob ? r.url : null;
    silent = false;
    offset = 0;
    const seekable = r.blob || format(song).format === "raw";
    if (at && !seekable) { offset = Math.floor(at); cur.src = urlFor(song, offset); }
    else {
      cur.src = r.url;
      if (at) cur.addEventListener("loadedmetadata", () => { if (id === loadId) cur.currentTime = at; }, { once: true });
    }
    cur.playbackRate = cur.defaultPlaybackRate = store.get().rate;
    applyVolume();
    if (getPrefs().eq) wireEq();
    begin(song);
    if (play) start();
  };
  // Synchronous whenever possible: see the note at the top.
  if (ready?.id === song.id) { const r = ready; ready = null; go(r); }
  else if (!isDownloaded(song.id)) go({ url: urlFor(song), blob: false });
  else { if (play) unlock(); void resolve(song).then(go); }
}

function start() {
  const id = loadId;
  if (ctx?.state === "suspended") void ctx.resume();
  cur.play().catch((e: DOMException) => {
    if (id !== loadId || e.name === "AbortError") return;
    if (e.name === "NotAllowedError") { store.set({ playing: false, loading: false }); toast("Press play to start"); }
  });
}

/** Everything that follows a track becoming current. */
function begin(song: Song) {
  heard = { id: song.id, secs: 0, at: Date.now(), sent: false, last: -1, announced: false };
  metadata();
  persist();
  syncSoon();
  void extend().then(prepare);
}

/** Songs left in the list to draw on once it ends. */
let extending = false;
async function extend() {
  const s = store.get();
  if (!getPrefs().autoplay || s.repeat !== "off" || extending || s.station || s.queue.length - s.index > 2 || !s.queue.length) return;
  extending = true;
  try {
    const seed = s.queue[s.queue.length - 1].song;
    const more = await radioFor(seed, new Set(s.queue.map((q) => q.song.id)), 20);
    if (more.length && store.get().queue.at(-1)?.song.id === seed.id) store.set({ queue: [...store.get().queue, ...more.map((song) => ({ uid: uid++, song }))] });
  } finally { extending = false; }
}

/* --------------------------------------------------------------- order */

/** The index that follows, or -1. `auto`: at a track's natural end. */
function nextIndex(auto: boolean): number {
  const { queue, index, repeat } = store.get();
  if (!queue.length) return -1;
  if (auto && repeat === "one") return index;
  if (index + 1 < queue.length) return index + 1;
  return repeat === "all" ? 0 : -1;
}

export function next(auto = false) {
  if (store.get().station) return;
  const i = nextIndex(auto);
  if (i >= 0) return load(i, true);
  // the end of the list
  finishScrobble();
  cur.pause();
  store.set({ playing: false, loading: false });
  if (store.get().queue.length) load(0, false);
}
export function prev() {
  const s = store.get();
  if (s.station) return;
  if (position() > 3 || (s.index === 0 && s.repeat !== "all")) return seek(0);
  load(s.index > 0 ? s.index - 1 : s.queue.length - 1, true);
}

export const position = () => (silent ? clockStore.get().pos : offset + (cur.currentTime || 0));
export function seek(t: number) {
  const song = currentSong();
  if (!song || store.get().station) return;
  t = Math.max(0, Math.min(t, (song.duration || Infinity) - 0.5));
  if (!cur.src || silent) return load(store.get().index, store.get().playing, t);
  if (blobUrl || format(song).format === "raw") cur.currentTime = t;
  else {
    // a converted stream: ask for it again from there
    const wasPlaying = !cur.paused;
    offset = Math.floor(t);
    cur.src = urlFor(song, offset);
    cur.playbackRate = store.get().rate;
    if (wasPlaying) start();
  }
  clockStore.set({ pos: t });
  heard.last = -1;
  positionState();
  syncSoon();
}
export function toggle() {
  const s = store.get();
  if (s.playing || s.loading) return pause();
  resume();
}
export function pause() { endFade(); cur.pause(); store.set({ playing: false, loading: false }); }
export function resume() {
  const s = store.get();
  if (s.station) { cur.src = s.station.streamUrl; store.set({ loading: true }); return start(); }
  if (s.index < 0) return;
  if (!cur.src || silent || cur.error) return load(s.index, true, clockStore.get().pos);
  start();
}

/* --------------------------------------------------------------- queue */

const items = (songs: Song[], queued = false): QItem[] => songs.map((song) => ({ uid: uid++, song, ...(queued ? { queued } : {}) }));
let original: number[] | null = saved.shuffle ? (saved.queue ?? []).map((q) => q.uid) : null;

export function playSongs(songs: Song[], o: { start?: number; source?: Source; shuffle?: boolean } = {}) {
  if (!songs.length) return toast("Nothing to play here yet");
  let q = items(songs);
  let i = o.start ?? 0;
  const mix = o.shuffle ?? store.get().shuffle;
  original = null;
  if (mix) {
    original = q.map((x) => x.uid);
    if (o.start === undefined) { q = shuffled(q); i = 0; }
    else { const first = q[i]; q = [first, ...shuffled(q.filter((x) => x !== first))]; i = 0; }
  }
  store.set({ queue: q, shuffle: mix, source: o.source ?? null });
  dropReady();
  load(i, true);
}
/** Plays once the songs arrive; keeps the tap's permission to make sound. */
export async function playLater(get: Promise<Song[]>, o: { source?: Source; shuffle?: boolean } = {}) {
  unlock();
  try { playSongs(await get, o); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't play that"); }
}
export function setShuffle(on: boolean) {
  const s = store.get();
  const now = s.queue[s.index];
  if (on) {
    original = s.queue.map((q) => q.uid);
    const rest = s.queue.slice(s.index + 1);
    const hand = rest.filter((q) => q.queued);
    const pool = [...s.queue.slice(0, s.index), ...rest.filter((q) => !q.queued)];
    store.set({ shuffle: true, queue: now ? [now, ...hand, ...shuffled(pool)] : s.queue, index: now ? 0 : s.index });
  } else {
    const rank = new Map((original ?? []).map((u, i) => [u, i]));
    const known = s.queue.filter((q) => rank.has(q.uid)).sort((a, b) => rank.get(a.uid)! - rank.get(b.uid)!);
    const extra = s.queue.filter((q) => !rank.has(q.uid) && q !== now);
    let q = known;
    if (now && !rank.has(now.uid)) q = [now, ...known];
    const at = now ? q.indexOf(now) : -1;
    q = [...q.slice(0, at + 1), ...extra.filter((x) => x.queued), ...q.slice(at + 1), ...extra.filter((x) => !x.queued)];
    original = null;
    store.set({ shuffle: false, queue: q, index: at });
  }
  changed();
}
export function cycleRepeat() {
  const r = store.get().repeat;
  store.set({ repeat: r === "off" ? "all" : r === "all" ? "one" : "off" });
  changed();
}
const changed = () => { persist(); syncSoon(); void extend().then(prepare); };

export function playNext(songs: Song[]) {
  const s = store.get();
  if (s.index < 0) return playSongs(songs);
  store.set({ queue: [...s.queue.slice(0, s.index + 1), ...items(songs, true), ...s.queue.slice(s.index + 1)] });
  changed();
  toast(songs.length === 1 ? "Playing next" : `${songs.length} songs playing next`);
}
export function addToQueue(songs: Song[]) {
  const s = store.get();
  if (s.index < 0) return playSongs(songs);
  let at = s.index + 1;
  while (s.queue[at]?.queued) at++;
  store.set({ queue: [...s.queue.slice(0, at), ...items(songs, true), ...s.queue.slice(at)] });
  changed();
  toast(songs.length === 1 ? "Added to queue" : `${songs.length} songs added to queue`);
}
export const jumpTo = (u: number) => { const i = store.get().queue.findIndex((q) => q.uid === u); if (i >= 0) load(i, true); };
export function removeFromQueue(u: number) {
  const s = store.get();
  const i = s.queue.findIndex((q) => q.uid === u);
  if (i < 0 || i === s.index) return;
  store.set({ queue: s.queue.filter((q) => q.uid !== u), index: i < s.index ? s.index - 1 : s.index });
  changed();
}
/** Reorders what's still to come. `uids` is the new order of the upcoming items. */
export function reorderUpcoming(uids: number[]) {
  const s = store.get();
  const by = new Map(s.queue.map((q) => [q.uid, q]));
  const up = uids.map((u) => by.get(u)!).filter(Boolean);
  // an item dragged below the list's own songs belongs to the list again
  let hand = true;
  store.set({ queue: [...s.queue.slice(0, s.index + 1), ...up.map((q) => { if (!q.queued) hand = false; return q.queued && !hand ? { ...q, queued: false } : q; })] });
  changed();
}
export function clearUpcoming(onlyQueued = false) {
  const s = store.get();
  store.set({ queue: s.queue.filter((q, i) => i <= s.index || (onlyQueued && !q.queued)) });
  persist(); syncSoon(); void prepare();
}
export function stopAll() {
  endFade(); loadId++;
  cur.pause(); cur.removeAttribute("src");
  dropReady();
  store.set({ queue: [], index: -1, playing: false, loading: false, station: null, source: null });
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
/** Updates a song wherever it sits in the queue (a like, a rating). */
export const patchQueue = (id: string, p: Partial<Song>) => store.set({ queue: store.get().queue.map((q) => (q.song.id === id ? { ...q, song: { ...q.song, ...p } } : q)) });

export function playStation(st: Station) {
  endFade(); finishScrobble(); loadId++; silent = false; offset = 0;
  store.set({ station: st, loading: true });
  clockStore.set({ pos: 0, dur: 0, buffered: 0 });
  cur.src = st.streamUrl;
  applyVolume();
  start();
  metadata();
}

/* ---------------------------------------------------- volume, rate, sleep */

export function setVolume(v: number) { store.set({ volume: Math.max(0, Math.min(1, v)), muted: false }); applyVolume(); persist(); }
export function toggleMute() { store.set({ muted: !store.get().muted }); applyVolume(); }
export function setRate(r: number) { store.set({ rate: r }); cur.playbackRate = cur.defaultPlaybackRate = r; positionState(); }
let sleepTimer = 0;
export function setSleep(minutes: number | "track" | null) {
  clearTimeout(sleepTimer);
  if (minutes === null) return store.set({ sleep: null });
  if (minutes === "track") return store.set({ sleep: { at: null, endOfTrack: true } });
  store.set({ sleep: { at: Date.now() + minutes * 60e3, endOfTrack: false } });
  sleepTimer = window.setTimeout(sleepNow, minutes * 60e3);
}
function sleepNow() { store.set({ sleep: null }); clearTimeout(sleepTimer); pause(); }

/* ----------------------------------------------------------- scrobbling */

let heard = { id: "", secs: 0, at: 0, sent: false, last: -1, announced: false };
const PENDING = "audium.scrobbles";
function tick() {
  const song = currentSong();
  if (!song || heard.id !== song.id || store.get().station) return;
  const t = cur.currentTime;
  if (heard.last >= 0) { const d = t - heard.last; if (d > 0 && d < 3) heard.secs += d; }
  heard.last = t;
  if (!heard.announced && heard.secs > 2) { heard.announced = true; if (getPrefs().scrobble) api.scrobble(song.id, false).catch(() => {}); }
  if (!heard.sent && heard.secs >= Math.min(240, song.duration / 2)) submit(song.id);
}
function submit(id: string) {
  heard.sent = true;
  patchSong(id, (s) => ({ playCount: (s.playCount ?? 0) + 1, played: new Date().toISOString() }));
  if (!getPrefs().scrobble) return;
  const at = heard.at;
  api.scrobble(id, true, at).catch(() => writeJson(PENDING, [...readJson<[string, number][]>(PENDING, []), [id, at]].slice(-500)));
}
function finishScrobble() { heard = { ...heard, id: "" }; }
export async function flushScrobbles() {
  const all = readJson<[string, number][]>(PENDING, []);
  if (!all.length) return;
  writeJson(PENDING, []);
  const left: [string, number][] = [];
  for (const [id, at] of all) await api.scrobble(id, true, at).catch(() => left.push([id, at]));
  if (left.length) writeJson(PENDING, [...left, ...readJson<[string, number][]>(PENDING, [])]);
}
window.addEventListener("online", () => void flushScrobbles());

/* ------------------------------------------------- saving the queue */

export const DEVICE = isIOS ? (/iPad|Mac/.test(navigator.platform) ? "iPad" : "iPhone") : /Android/.test(navigator.userAgent) ? "Android" : "Computer";
function persist() {
  const s = store.get();
  // a window around the current song keeps localStorage small with huge lists
  const from = Math.max(0, s.index - 100);
  const queue = s.queue.slice(from, s.index + 400);
  writeJson(KEY, { queue, index: s.index - from, shuffle: s.shuffle, repeat: s.repeat, source: s.source, volume: s.volume, position: position(), savedAt: Date.now() });
}
let syncTimer = 0;
/** Tells the server where you are, so another device can carry on. */
function syncSoon() {
  clearTimeout(syncTimer);
  syncTimer = window.setTimeout(syncNow, 4000);
}
function syncNow() {
  clearTimeout(syncTimer);
  const s = store.get();
  const song = currentSong();
  if (!song || s.station) return;
  const from = Math.max(0, s.index - 20);
  api.saveQueue(s.queue.slice(from, s.index + 180).map((q) => q.song.id), song.id, Math.floor(position() * 1000)).catch(() => {});
}
export interface Handoff { songs: Song[]; index: number; position: number; by: string }
/** A newer queue saved by another device or app, if there is one. */
export async function findHandoff(): Promise<Handoff | null> {
  const q = await api.loadQueue().catch(() => null);
  if (!q?.entry?.length || store.get().playing) return null;
  const same = currentSong()?.id === q.current;
  if (same || (q.changed && +new Date(q.changed) <= (saved.savedAt ?? 0) + 15000)) return null;
  return { songs: q.entry, index: Math.max(0, q.entry.findIndex((s) => s.id === q.current)), position: (q.position ?? 0) / 1000, by: q.changedBy && q.changedBy !== CLIENT ? q.changedBy : "another device" };
}
export function takeHandoff(h: Handoff) {
  store.set({ queue: items(h.songs), shuffle: false, source: { label: "Your other device" } });
  original = null;
  dropReady();
  load(h.index, true, h.position);
}

/* ------------------------------------------------ lock screen controls */

const ms = navigator.mediaSession as MediaSession | undefined;
function metadata() {
  if (!ms || typeof MediaMetadata === "undefined") return;
  const st = store.get().station;
  const s = currentSong();
  if (st) ms.metadata = new MediaMetadata({ title: st.name, artist: "Radio", artwork: [{ src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }] });
  else if (s)
    ms.metadata = new MediaMetadata({
      title: s.title, artist: s.artist ?? "", album: s.album ?? "",
      artwork: s.coverArt ? [256, 512].map((n) => ({ src: new URL(coverUrl(s.coverArt, n)!, location.href).href, sizes: `${n}x${n}` })) : [{ src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }],
    });
}
function positionState() {
  const s = currentSong();
  if (!ms?.setPositionState || !s?.duration || store.get().station) return;
  try { ms.setPositionState({ duration: s.duration, position: Math.min(Math.max(0, position()), s.duration), playbackRate: cur.playbackRate || 1 }); } catch { /* briefly out of range */ }
}
if (ms) {
  const on = (a: MediaSessionAction, f: MediaSessionActionHandler) => { try { ms.setActionHandler(a, f); } catch { /* unknown action */ } };
  on("play", () => resume());
  on("pause", () => pause());
  // No seekforward/seekbackward: with those set, iOS shows ±10 s in place of the track buttons.
  on("previoustrack", () => prev());
  on("nexttrack", () => next());
  on("seekto", (d) => d.seekTime !== undefined && seek(d.seekTime));
  on("stop", () => pause());
}

/* -------------------------------------------------------- audio events */

const bound = new WeakSet<HTMLAudioElement>();
let lastSave = 0;
function bind(a: HTMLAudioElement) {
  if (bound.has(a)) return;
  bound.add(a);
  const mine = (f: () => void) => () => { if (a === cur && !silent) f(); };
  a.addEventListener("playing", mine(() => { errors = 0; store.set({ playing: true, loading: false }); if (ms) ms.playbackState = "playing"; positionState(); }));
  a.addEventListener("pause", mine(() => {
    if (a.ended) return;
    store.set({ playing: false }); if (ms) ms.playbackState = "paused"; persist(); syncSoon(); positionState();
  }));
  a.addEventListener("waiting", mine(() => { if (!a.paused) store.set({ loading: true }); }));
  a.addEventListener("canplay", mine(() => { if (store.get().loading && !a.paused) store.set({ loading: false }); }));
  a.addEventListener("seeked", mine(positionState));
  a.addEventListener("timeupdate", mine(() => {
    const s = store.get();
    if (s.station) return clockStore.set({ pos: a.currentTime });
    const song = currentSong();
    if (!song || a.readyState === 0) return;
    const dur = song.duration || a.duration;
    const end = a.buffered.length ? a.buffered.end(a.buffered.length - 1) : 0;
    clockStore.set({ pos: position(), dur, buffered: blobUrl ? dur : offset + end });
    tick();
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); persist(); }
    const left = dur - position();
    if (blobUrl || left < 45 || offset + end >= dur - 1) void preload();
    const cf = getPrefs().crossfade;
    if (cf && volumeWorks && !fade && !a.paused && left <= cf && left > 0.3 && dur > cf * 3 && s.repeat !== "one" && !s.sleep?.endOfTrack) {
      const n = s.queue[nextIndex(true)]?.song;
      // songs that run on from each other on an album stay joined
      if (n && !(n.albumId === song.albumId && (n.track ?? 0) === (song.track ?? 0) + 1)) crossfade(cf);
    }
  }));
  a.addEventListener("ended", mine(() => {
    if (store.get().station) return store.set({ playing: false });
    if (store.get().sleep?.endOfTrack) { const i = nextIndex(false); if (i >= 0) load(i, false); return sleepNow(); }
    next(true);
  }));
  a.addEventListener("error", mine(() => {
    if (!a.getAttribute("src")) return;
    const s = store.get();
    if (s.station) { store.set({ playing: false, loading: false }); return toast(`${s.station.name} isn't answering`); }
    const song = currentSong();
    if (!song) return;
    if (!navigator.onLine) { store.set({ playing: false, loading: false }); return toast("You're offline. Downloaded songs still play."); }
    // (an MP3 is already what we'd convert to, so asking again wouldn't help)
    if (forced !== song.id && format(song).format === "raw" && song.suffix !== "mp3") { forced = song.id; dropReady(); if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; } const at = clockStore.get().pos; offset = Math.floor(at); cur.src = urlFor(song, offset); return start(); }
    if (++errors >= 3 || nextIndex(false) < 0) { errors = 0; store.set({ playing: false, loading: false }); return toast("Couldn't play this. Check the server."); }
    toast(`Skipped ${song.title}: it wouldn't play`);
    next();
  }));
}
bind(cur);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { persist(); syncNow(); }
  else {
    const at = store.get().sleep?.at; // timers can stall while the phone sleeps
    if (at && Date.now() > at) sleepNow();
    if (!silent && cur.src) store.set({ playing: !cur.paused });
    metadata(); positionState();
  }
});
window.addEventListener("pagehide", persist);
if (currentSong()) { metadata(); clockStore.set({ dur: currentSong()!.duration }); }
