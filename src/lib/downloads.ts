import { getSession, streamUrl, type Song } from "./api";
import { idb } from "./idb";
import { getPrefs } from "./prefs";
import { createStore, useStore } from "./store";
import { toast } from "./toast";

/* Songs kept on this device (IndexedDB, so it also works over plain http). */
interface Saved { song: Song; size: number; at: number }
interface D { items: Record<string, Saved>; queue: Song[]; active: string | null; done: number; loaded: boolean }
const store = createStore<D>({ items: {}, queue: [], active: null, done: 0, loaded: false });
const key = () => `downloads:${getSession()?.user}`;
export const useDownloads = () => useStore(store, (s) => s);
export const isDownloaded = (id: string) => !!store.get().items[id];

export async function loadDownloads() {
  const items = await idb.get<Record<string, Saved>>("kv", key()).catch(() => undefined);
  store.set({ items: items ?? {}, loaded: true });
}
const save = () => idb.set("kv", key(), store.get().items);

export function download(songs: Song[]) {
  const s = store.get();
  const waiting = new Set(s.queue.map((x) => x.id));
  const add = songs.filter((x) => !s.items[x.id] && !waiting.has(x.id) && s.active !== x.id);
  if (!add.length) return toast("Already downloaded");
  store.set({ queue: [...s.queue, ...add] });
  toast(add.length === 1 ? "Downloading" : `Downloading ${add.length} songs`);
  void navigator.storage?.persist?.().catch(() => {});
  void pump();
}

async function pump() {
  if (store.get().active) return;
  while (store.get().queue.length) {
    const [song, ...rest] = store.get().queue;
    store.set({ queue: rest, active: song.id });
    try {
      const q = getPrefs().downloadQuality;
      const native = q === "original" && !canPlay(song) ? { format: "mp3", bitRate: 320 } : q === "original" ? { format: "raw" } : { format: "mp3", bitRate: Number(q) };
      const r = await fetch(streamUrl(song.id, native));
      if (!r.ok || !/^(audio|application\/octet|video)/.test(r.headers.get("content-type") ?? "")) throw new Error();
      const blob = await r.blob();
      await idb.set("audio", song.id, { type: blob.type, data: await blob.arrayBuffer() }); // bytes, because Safari can refuse to store a Blob
      store.set({ items: { ...store.get().items, [song.id]: { song, size: blob.size, at: Date.now() } }, done: store.get().done + 1 });
      await save();
    } catch (e) {
      const full = e instanceof DOMException && e.name === "QuotaExceededError";
      toast(full ? "This device is out of space for downloads" : `Couldn't download ${song.title}`);
      if (full) store.set({ queue: [] });
    }
  }
  store.set({ active: null });
}
export async function removeDownloads(ids: string[]) {
  const items = { ...store.get().items };
  const gone = new Set(ids);
  for (const id of ids) { delete items[id]; await idb.del("audio", id).catch(() => {}); }
  store.set({ items, queue: store.get().queue.filter((s) => !gone.has(s.id)) });
  await save();
}
export const cancelDownloads = () => store.set({ queue: [] });
export async function readAudio(id: string): Promise<Blob | undefined> {
  const r = await idb.get<{ type: string; data: ArrayBuffer }>("audio", id);
  return r && new Blob([r.data], { type: r.type });
}

const probe = document.createElement("audio");
const TYPES: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", wav: "audio/wav", ogg: 'audio/ogg; codecs="vorbis"', oga: 'audio/ogg; codecs="vorbis"',
  opus: 'audio/ogg; codecs="opus"', webm: "audio/webm", aif: "audio/aiff", aiff: "audio/aiff", alac: "audio/mp4", wma: "audio/x-ms-wma", ape: "audio/ape", dsf: "audio/dsf", wv: "audio/wavpack", mpc: "audio/musepack",
};
/** Whether this browser plays the stored file as it is. */
export function canPlay(s: Song): boolean {
  const t = TYPES[(s.suffix ?? "").toLowerCase()] ?? s.contentType;
  return !t || probe.canPlayType(t) !== "";
}
