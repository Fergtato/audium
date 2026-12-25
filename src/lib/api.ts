/*
 * The Subsonic/OpenSubsonic client. Requests go to this app's own origin
 * (nginx passes /rest and /auth to Navidrome), so there is no CORS and cover
 * art and audio are same-origin. The password is used once, to sign in; only
 * Navidrome's salted token is kept.
 */

export interface ReplayGain { trackGain?: number; albumGain?: number; trackPeak?: number; albumPeak?: number }
export interface Named { id: string; name: string }
export interface Song {
  id: string; title: string; album?: string; albumId?: string; artist?: string; artistId?: string; artists?: Named[];
  track?: number; discNumber?: number; year?: number; genre?: string; genres?: { name: string }[]; coverArt?: string;
  size?: number; contentType?: string; suffix?: string; duration: number; bitRate?: number; samplingRate?: number; bitDepth?: number;
  created?: string; starred?: string; userRating?: number; playCount?: number; played?: string; explicitStatus?: string;
  replayGain?: ReplayGain; bpm?: number; path?: string;
}
export interface Album {
  id: string; name: string; artist: string; artistId?: string; coverArt?: string; songCount: number; duration: number; created?: string;
  year?: number; genre?: string; genres?: { name: string }[]; starred?: string; playCount?: number; played?: string; userRating?: number;
  song?: Song[]; isCompilation?: boolean; releaseTypes?: string[]; recordLabels?: { name: string }[]; discTitles?: { disc: number; title: string }[]; explicitStatus?: string;
}
export interface Artist { id: string; name: string; coverArt?: string; albumCount?: number; starred?: string; album?: Album[]; roles?: string[] }
export interface ArtistInfo { biography?: string; similarArtist?: Artist[]; lastFmUrl?: string }
export interface Playlist {
  id: string; name: string; comment?: string; owner?: string; public?: boolean; songCount: number; duration: number; coverArt?: string;
  created?: string; changed?: string; entry?: Song[]; readonly?: boolean;
}
export interface Genre { value: string; songCount: number; albumCount: number }
export interface LyricLine { start?: number; value: string }
export interface Lyrics { synced: boolean; line: LyricLine[]; offset?: number }
export interface Station { id: string; name: string; streamUrl: string; homePageUrl?: string }
export interface NowPlayingEntry extends Song { username: string; minutesAgo: number; playerName?: string }

export interface Session { user: string; name: string; admin: boolean; salt: string; token: string }

export const CLIENT = "Audium";
const KEY = "audium.session";

export class ApiError extends Error {
  constructor(message: string, public code = 0) { super(message); }
}

let session: Session | null = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; }
})();
const watchers = new Set<() => void>();
export const getSession = () => session;
export const onSession = (l: () => void) => { watchers.add(l); return () => { watchers.delete(l); }; };
export function setSession(s: Session | null) {
  session = s;
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* private window: signed in until reload */ }
  watchers.forEach((l) => l());
}

export async function signIn(username: string, password: string) {
  let r: Response;
  try {
    r = await fetch("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
  } catch { throw new ApiError("Couldn't reach the server. Check your connection."); }
  if (r.status === 401) throw new ApiError("Wrong username or password.");
  if (r.status === 429) throw new ApiError("Too many attempts. Wait a minute, then try again.");
  if (!r.ok) throw new ApiError(`Navidrome didn't answer (${r.status}).`);
  const d = await r.json();
  if (!d.subsonicToken) throw new ApiError("That server doesn't look like Navidrome.");
  setSession({ user: d.username, name: d.name || d.username, admin: !!d.isAdmin, salt: d.subsonicSalt, token: d.subsonicToken });
}

type Params = Record<string, string | number | boolean | undefined | (string | number)[]>;

function query(params: Params = {}): URLSearchParams {
  const q = new URLSearchParams({ u: session?.user ?? "", s: session?.salt ?? "", t: session?.token ?? "", v: "1.16.1", c: CLIENT, f: "json" });
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => q.append(k, String(x)));
    else q.set(k, String(v));
  }
  return q;
}

/** Calls an endpoint. POST form bodies, so long id lists never hit a URL limit. */
export async function call<T = Record<string, never>>(method: string, params?: Params): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/rest/${method}`, { method: "POST", body: query(params) });
  } catch { throw new ApiError("Couldn't reach the server."); }
  if (!r.ok) throw new ApiError(`The server answered ${r.status}.`, r.status);
  const body = (await r.json())["subsonic-response"];
  if (body?.status !== "ok") {
    const e = body?.error ?? {};
    if (e.code === 40 || e.code === 44) setSession(null); // password changed elsewhere
    throw new ApiError(e.message ?? "Something went wrong.", e.code);
  }
  return body as T;
}

export const coverUrl = (id: string | undefined, size = 300) => (id ? `/rest/getCoverArt?${query({ id, size, day: /^(pl|ar)-/.test(id) ? new Date().toDateString().replace(/ /g, "") : undefined })}` : null); // Navidrome sends a stand-in for playlists and artists until it has made the real picture, so those are asked for again each day

export function streamUrl(id: string, o: { format?: string; bitRate?: number; offset?: number } = {}) {
  return `/rest/stream?${query({ id, format: o.format, maxBitRate: o.bitRate, timeOffset: o.offset || undefined, estimateContentLength: o.format && o.format !== "raw" ? true : undefined })}`;
}

const arr = <T,>(x: T[] | undefined): T[] => x ?? [];

export type AlbumListType = "newest" | "recent" | "frequent" | "random" | "starred" | "highest" | "alphabeticalByName" | "alphabeticalByArtist" | "byYear" | "byGenre";

export const api = {
  albums: (type: AlbumListType, size = 24, offset = 0, extra: Params = {}) =>
    call<{ albumList2: { album?: Album[] } }>("getAlbumList2", { type, size, offset, ...extra }).then((r) => arr(r.albumList2.album)),
  album: (id: string) => call<{ album: Album }>("getAlbum", { id }).then((r) => ({ ...r.album, song: arr(r.album.song) })),
  artists: () => call<{ artists: { index?: { artist: Artist[] }[] } }>("getArtists").then((r) => arr(r.artists.index).flatMap((i) => i.artist)),
  artist: (id: string) => call<{ artist: Artist }>("getArtist", { id }).then((r) => ({ ...r.artist, album: arr(r.artist.album) })),
  artistInfo: (id: string) => call<{ artistInfo2: ArtistInfo }>("getArtistInfo2", { id, count: 12 }).then((r) => r.artistInfo2 ?? {}),
  topSongs: (artist: string) => call<{ topSongs: { song?: Song[] } }>("getTopSongs", { artist, count: 20 }).then((r) => arr(r.topSongs?.song)),
  similar: (id: string, count = 50) => call<{ similarSongs2: { song?: Song[] } }>("getSimilarSongs2", { id, count }).then((r) => arr(r.similarSongs2?.song)),
  search: (q: string, n = { artist: 12, album: 18, song: 30 }) =>
    call<{ searchResult3: { artist?: Artist[]; album?: Album[]; song?: Song[] } }>("search3", { query: q, artistCount: n.artist, albumCount: n.album, songCount: n.song })
      .then((r) => ({ artists: arr(r.searchResult3.artist), albums: arr(r.searchResult3.album), songs: arr(r.searchResult3.song) })),
  songPage: (offset: number, size: number) =>
    call<{ searchResult3: { song?: Song[] } }>("search3", { query: "", artistCount: 0, albumCount: 0, songCount: size, songOffset: offset }).then((r) => arr(r.searchResult3.song)),
  genres: () => call<{ genres: { genre?: Genre[] } }>("getGenres").then((r) => arr(r.genres.genre).sort((a, b) => b.songCount - a.songCount)),
  starred: () => call<{ starred2: { artist?: Artist[]; album?: Album[]; song?: Song[] } }>("getStarred2").then((r) => ({ artists: arr(r.starred2.artist), albums: arr(r.starred2.album), songs: arr(r.starred2.song) })),
  star: (kind: "song" | "album" | "artist", id: string, on: boolean) => call(on ? "star" : "unstar", { [kind === "song" ? "id" : `${kind}Id`]: id }),
  rate: (id: string, rating: number) => call("setRating", { id, rating }),
  playlists: () => call<{ playlists: { playlist?: Playlist[] } }>("getPlaylists").then((r) => arr(r.playlists.playlist)),
  playlist: (id: string) => call<{ playlist: Playlist }>("getPlaylist", { id }).then((r) => ({ ...r.playlist, entry: arr(r.playlist.entry) })),
  createPlaylist: (name: string, songId: string[] = []) => call<{ playlist: Playlist }>("createPlaylist", { name, songId }).then((r) => r.playlist),
  /** Replaces a playlist's songs (reordering). */
  setPlaylistSongs: (playlistId: string, songId: string[]) => call("createPlaylist", { playlistId, songId }),
  updatePlaylist: (playlistId: string, p: { name?: string; comment?: string; public?: boolean; songIdToAdd?: string[]; songIndexToRemove?: number[] }) => call("updatePlaylist", { playlistId, ...p }),
  deletePlaylist: (id: string) => call("deletePlaylist", { id }),
  scrobble: (id: string, submission: boolean, time?: number) => call("scrobble", { id, submission, time }),
  nowPlaying: () => call<{ nowPlaying: { entry?: NowPlayingEntry[] } }>("getNowPlaying").then((r) => arr(r.nowPlaying.entry)),
  lyrics: async (s: Song): Promise<Lyrics | null> => {
    const r = await call<{ lyricsList: { structuredLyrics?: Lyrics[] } }>("getLyricsBySongId", { id: s.id });
    const all = arr(r.lyricsList?.structuredLyrics).filter((l) => l.line?.length);
    return all.find((l) => l.synced) ?? all[0] ?? null;
  },
  stations: () => call<{ internetRadioStations: { internetRadioStation?: Station[] } }>("getInternetRadioStations").then((r) => arr(r.internetRadioStations.internetRadioStation)),
  addStation: (name: string, streamUrl: string) => call("createInternetRadioStation", { name, streamUrl }),
  removeStation: (id: string) => call("deleteInternetRadioStation", { id }),
  share: (id: string) => call<{ shares: { share: { url: string }[] } }>("createShare", { id }).then((r) => r.shares.share[0]?.url),
  saveQueue: (id: string[], current: string | undefined, position: number) => call("savePlayQueue", { id, current, position }),
  loadQueue: () => call<{ playQueue?: { entry?: Song[]; current?: string; position?: number; changed?: string; changedBy?: string } }>("getPlayQueue").then((r) => r.playQueue ?? null),
  scanStatus: () => call<{ scanStatus: { scanning: boolean; count: number; lastScan?: string } }>("getScanStatus").then((r) => r.scanStatus),
  startScan: () => call("startScan"),
};
