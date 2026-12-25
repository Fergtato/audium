import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { normName, type AlbumDetails, type AlbumSummary, type ArtistDetails, type ArtistInLidarr, type ArtistSummary, type GetState, type LidarrArtist, type LidarrOptions, type LidarrSettings, type MonitorOption, type ReleaseGroup, type Requests, type SearchResults, type Track } from "../../shared/music";
import { getSession } from "./api";
import { queryClient, refresh } from "./data";
import { useLibrary } from "./library";
import { createStore, useStore } from "./store";
import { errText, toast } from "./toast";
import { pause, player } from "../player/engine";

/* Getting new music: Audium's own server (/api), which looks things up and talks to Lidarr. */

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const s = getSession();
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method, headers: { "x-nd-user": encodeURIComponent(s?.user ?? ""), "x-nd-token": s?.token ?? "", "x-nd-salt": s?.salt ?? "", ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Error("Couldn't reach the server."); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error ?? (r.status >= 502 ? "Audium's request server isn't answering." : `The server answered ${r.status}.`));
  return j as T;
}

export interface CatalogueArtist { artist: ArtistDetails; top: Track[]; albums: AlbumSummary[]; related: ArtistSummary[] }
export interface Discover { albums: AlbumSummary[]; releases: AlbumSummary[]; artists: ArtistSummary[] }
export interface AddBody { mbid: string; monitor: MonitorOption; albums: string[]; search: boolean; qualityProfileId?: number; metadataProfileId?: number; rootFolder?: string }
const HOUR = 60 * 60_000;

export const useGet = () => useQuery({ queryKey: ["get", "state"], queryFn: () => call<GetState>("GET", "/state"), staleTime: 5 * 60_000 });
/** This person can ask for new music. */
export const useCanGet = () => !!useGet().data?.allowed;
export const useGetSearch = (q: string, on: boolean) => useQuery({ enabled: on && q.length > 1, queryKey: ["get", "search", q], queryFn: () => call<SearchResults>("GET", `/search?q=${encodeURIComponent(q)}`), staleTime: HOUR });
export const useDiscover = (on: boolean) => useQuery({ enabled: on, queryKey: ["get", "discover"], queryFn: () => call<Discover>("GET", "/discover"), staleTime: HOUR });
export const useCatalogueArtist = (id: number) => useQuery({ enabled: id > 0, queryKey: ["get", "artist", id], queryFn: () => call<CatalogueArtist>("GET", `/artist/${id}`), staleTime: HOUR });
export const useCatalogueAlbum = (id: number) => useQuery({ enabled: id > 0, queryKey: ["get", "album", id], queryFn: () => call<AlbumDetails>("GET", `/album/${id}`), staleTime: HOUR });
export const useFindArtist = (name: string | undefined, on: boolean) => useQuery({ enabled: on && !!name, queryKey: ["get", "find", name], queryFn: () => call<ArtistSummary | null>("GET", `/find-artist?name=${encodeURIComponent(name!)}`), staleTime: HOUR });
export const useCatalogueAlbums = (id: number | undefined) => useQuery({ enabled: !!id, queryKey: ["get", "albums", id], queryFn: () => call<AlbumSummary[]>("GET", `/artist/${id}/albums`), staleTime: HOUR });
export const useRelated = (id: number | undefined) => useQuery({ enabled: !!id, queryKey: ["get", "related", id], queryFn: () => call<ArtistSummary[]>("GET", `/artist/${id}/related`), staleTime: HOUR });
export const useReleaseGroups = (mbid: string | null, on: boolean) => useQuery({ enabled: on && !!mbid, queryKey: ["get", "groups", mbid], queryFn: () => call<ReleaseGroup[]>("GET", `/release-groups/${mbid}`), staleTime: HOUR });
export const useLidarrOptions = (on: boolean) => useQuery({ enabled: on, queryKey: ["get", "options"], queryFn: () => call<LidarrOptions>("GET", "/lidarr/options") });
export const useLidarrArtists = (on: boolean) => useQuery({ enabled: on, queryKey: ["lidarr", "artists"], queryFn: () => call<LidarrArtist[]>("GET", "/lidarr/artists") });
/** Lidarr's side of an artist. Read again while a newly added artist's albums are still being filled in. */
export const useInLidarr = (id: number | null | undefined) => useQuery({
  enabled: !!id, queryKey: ["lidarr", "artist", id], queryFn: () => call<ArtistInLidarr>("GET", `/artist/${id}/lidarr?fresh`),
  refetchInterval: (q) => (q.state.data?.entry && (q.state.data.settling || !q.state.data.albums?.length) && q.state.dataUpdateCount < 40 ? 6_000 : false),
});
export const useRequests = (on: boolean, live = false) => useQuery({ enabled: on, queryKey: ["lidarr", "requests"], queryFn: () => call<Requests>("GET", "/requests"), refetchInterval: live ? 10_000 : false });

const changed = () => refresh("lidarr");
export const lidarr = {
  test: (b: { url?: string; apiKey?: string }) => call<{ version: string | null }>("POST", "/lidarr/test", b),
  save: async (b: Partial<LidarrSettings> & { apiKey?: string }) => { const s = await call<GetState>("PUT", "/lidarr", b); queryClient.setQueryData(["get", "state"], s); if (b.url || b.apiKey) { refresh("get"); changed(); } return s; },
  disconnect: async () => { const s = await call<GetState>("DELETE", "/lidarr"); queryClient.removeQueries({ queryKey: ["lidarr"] }); queryClient.setQueryData(["get", "state"], s); },
  add: (b: AddBody) => call("POST", "/artists", b).finally(changed),
  setAlbums: (artist: number, albumIds: number[], monitored: boolean, search: boolean) => call("POST", `/lidarr/artists/${artist}/albums`, { albumIds, monitored, search }).finally(changed),
  searchMissing: (artist: number) => call("POST", `/lidarr/artists/${artist}/search`, {}),
  monitor: (artist: number, monitored: boolean) => call("POST", `/lidarr/artists/${artist}/monitor`, { monitored }).finally(changed),
  remove: (artist: number) => call("DELETE", `/lidarr/artists/${artist}`).finally(changed),
};

/* Albums asked for just now, so every card shows it before Lidarr's own lists do. */
const asked = createStore<Record<number, "busy" | "done" | undefined>>({});
export const useAsked = (id: number) => useStore(asked, (s) => s[id]);
export async function requestAlbum(a: { id: number; title: string }) {
  if (asked.get()[a.id]) return;
  asked.set({ [a.id]: "busy" });
  try {
    await call("POST", "/request-album", { albumId: a.id });
    asked.set({ [a.id]: "done" });
    toast(`Requested ${a.title}`);
  } catch (e) { asked.set({ [a.id]: undefined }); toast(errText(e)); }
  changed();
}

/* ------------------------------------------------- what's already here */

export interface Owned { artist: (name: string) => string | undefined; album: (artist: string, title: string) => string | undefined }
/** Finds catalogue artists and albums in your own library, by name. */
export function useOwned(): Owned {
  const songs = useLibrary().songs;
  return useMemo(() => {
    const artists = new Map<string, string>(), albums = new Map<string, string>(), names = new Map<string, string>();
    const norm = (s: string) => { let v = names.get(s); if (v === undefined) names.set(s, (v = normName(s))); return v; };
    for (const s of songs) {
      const who = s.artists?.length ? s.artists : s.artist ? [{ id: s.artistId ?? "", name: s.artist }] : [];
      for (const a of who) {
        if (a.id) artists.set(norm(a.name), a.id);
        if (s.album && s.albumId) albums.set(`${norm(a.name)}\n${norm(s.album)}`, s.albumId);
      }
    }
    return { artist: (n) => artists.get(norm(n)), album: (a, t) => albums.get(`${norm(a)}\n${norm(t)}`) };
  }, [songs]);
}

/** Artists you play most, by name. */
export function useFavourites(n: number): string[] {
  const songs = useLibrary().songs;
  return useMemo(() => {
    const plays = new Map<string, number>();
    for (const s of songs) if (s.artist && s.playCount) plays.set(s.artists?.[0]?.name ?? s.artist, (plays.get(s.artists?.[0]?.name ?? s.artist) ?? 0) + s.playCount);
    return [...plays].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  }, [songs, n]);
}

/* ------------------------------------------------------------ previews */

const preview = createStore<{ id: number | null; loading: boolean }>({ id: null, loading: false });
let clip: HTMLAudioElement | null = null;
export const usePreview = () => useStore(preview, (s) => s);
export function stopPreview() { clip?.pause(); if (preview.get().id !== null) preview.set({ id: null, loading: false }); }
/** Plays 30 seconds of a song you don't have. Starts inside the tap, which iOS insists on. */
export function togglePreview(id: number) {
  if (preview.get().id === id) return stopPreview();
  if (!clip) {
    clip = new Audio();
    clip.onplaying = () => { if (player().playing) pause(); preview.set({ loading: false }); };
    clip.onended = stopPreview;
    clip.onerror = () => { if (preview.get().id !== null) { stopPreview(); toast("Couldn't play that preview."); } };
  }
  if (player().playing) pause();
  const s = getSession();
  clip.src = `/api/preview/${id}?${new URLSearchParams({ u: s?.user ?? "", t: s?.token ?? "", s: s?.salt ?? "" })}`;
  preview.set({ id, loading: true });
  void clip.play().catch(() => { /* a newer tap replaced it, or onerror says why */ });
}
