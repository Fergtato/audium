import { QueryClient, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api, type AlbumListType, type Song } from "./api";
import { patchSong } from "./library";
import { createStore, useStore } from "./store";
import { errText, toast } from "./toast";
import { patchQueue } from "../player/engine";

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, gcTime: 30 * 60_000, retry: 1, refetchOnWindowFocus: false } } });
const refresh = (...keys: string[]) => keys.forEach((k) => void queryClient.invalidateQueries({ queryKey: [k] }));

export const useAlbums = (type: AlbumListType, size = 24) => useQuery({ queryKey: ["albums", type, size], queryFn: () => api.albums(type, size), staleTime: type === "random" ? Infinity : 60_000 });
export const useAlbumPages = (type: AlbumListType, extra: Record<string, string | number> = {}, on = true) =>
  useInfiniteQuery({
    enabled: on, queryKey: ["album-pages", type, extra], initialPageParam: 0, queryFn: ({ pageParam }) => api.albums(type, 60, pageParam, extra),
    getNextPageParam: (last, all) => (last.length < 60 ? undefined : all.length * 60),
  });
export const getAlbum = (id: string) => queryClient.fetchQuery({ queryKey: ["album", id], queryFn: () => api.album(id), staleTime: 60_000 });
export const useAlbum = (id: string) => useQuery({ queryKey: ["album", id], queryFn: () => api.album(id) });
export const useArtists = () => useQuery({ queryKey: ["artists"], queryFn: api.artists, staleTime: 5 * 60_000 });
export const useArtist = (id: string) => useQuery({ enabled: !!id, queryKey: ["artist", id], queryFn: () => api.artist(id) });
export const useArtistInfo = (id: string) => useQuery({ queryKey: ["artist-info", id], queryFn: () => api.artistInfo(id), staleTime: Infinity });
export const useTopSongs = (name: string | undefined) => useQuery({ enabled: !!name, queryKey: ["top-songs", name], queryFn: () => api.topSongs(name!), staleTime: Infinity });
export const usePlaylists = () => useQuery({ queryKey: ["playlists"], queryFn: api.playlists });
export const usePlaylist = (id: string) => useQuery({ queryKey: ["playlist", id], queryFn: () => api.playlist(id) });
export const getPlaylist = (id: string) => queryClient.fetchQuery({ queryKey: ["playlist", id], queryFn: () => api.playlist(id), staleTime: 15_000 });
export const useStarred = () => useQuery({ queryKey: ["starred"], queryFn: api.starred });
export const useGenres = () => useQuery({ queryKey: ["genres"], queryFn: api.genres, staleTime: 5 * 60_000 });
export const useStations = () => useQuery({ queryKey: ["stations"], queryFn: api.stations });
export const useLyrics = (s: Song | null) => useQuery({ enabled: !!s, queryKey: ["lyrics", s?.id], queryFn: () => api.lyrics(s!), staleTime: Infinity });
export const useNowPlaying = () => useQuery({ queryKey: ["now-playing"], queryFn: api.nowPlaying, refetchInterval: 45_000 });

/* Likes and ratings: what you just changed wins over whatever a list was loaded with. */
const marks = createStore<Record<string, boolean | number>>({});
type Kind = "song" | "album" | "artist";
export const useLiked = (kind: Kind, x: { id: string; starred?: string } | null | undefined): boolean =>
  useStore(marks, (m) => (x ? ((m[`${kind}:${x.id}`] as boolean | undefined) ?? !!x.starred) : false));
export const isLiked = (kind: Kind, x: { id: string; starred?: string }) => (marks.get()[`${kind}:${x.id}`] as boolean | undefined) ?? !!x.starred;
export async function setLiked(kind: Kind, id: string, on: boolean) {
  const k = `${kind}:${id}`;
  marks.set({ [k]: on });
  try {
    await api.star(kind, id, on);
    if (kind === "song") { const starred = on ? new Date().toISOString() : undefined; patchSong(id, () => ({ starred })); patchQueue(id, { starred }); }
    toast(on ? (kind === "song" ? "Added to Liked songs" : kind === "artist" ? "Following" : "Saved to your library") : kind === "artist" ? "Unfollowed" : "Removed");
    refresh("starred");
  } catch (e) { marks.set({ [k]: !on }); toast(errText(e)); }
}
export const useRating = (x: { id: string; userRating?: number } | null) => useStore(marks, (m) => (x ? ((m[`rate:${x.id}`] as number | undefined) ?? x.userRating ?? 0) : 0));
export async function setRating(id: string, n: number) {
  const before = marks.get()[`rate:${id}`];
  marks.set({ [`rate:${id}`]: n });
  try { await api.rate(id, n); patchSong(id, () => ({ userRating: n })); } catch (e) { marks.set({ [`rate:${id}`]: before ?? 0 }); toast(errText(e)); }
}

/* Playlists */
export async function addToPlaylist(id: string, name: string, songs: Song[]) {
  try {
    const have = new Set((await getPlaylist(id)).entry!.map((s) => s.id));
    const add = songs.filter((s) => !have.has(s.id));
    if (!add.length) return toast(songs.length === 1 ? `Already in ${name}` : `All of these are already in ${name}`);
    await api.updatePlaylist(id, { songIdToAdd: add.map((s) => s.id) });
    toast(`Added ${add.length === 1 ? "" : `${add.length} songs `}to ${name}`);
    refresh("playlist", "playlists");
  } catch (e) { toast(errText(e)); }
}
export async function createPlaylist(name: string, songs: Song[] = []) {
  const p = await api.createPlaylist(name, songs.map((s) => s.id));
  refresh("playlists");
  toast(`Created ${name}`);
  return p;
}
export { refresh };
