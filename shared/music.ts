/*
 * Shapes shared by the server and the browser, from Cortex's Music app.
 * The catalogue (artists, albums, charts) is Deezer's, mapped so pages never
 * see its own fields; MusicBrainz ids (`mbid`) are what Lidarr uses.
 */

export interface ArtistSummary {
  /** Deezer artist id. */
  id: number;
  name: string;
  /** Square picture, 500px. */
  picture: string | null;
  fans: number;
  albums: number;
}

export interface ArtistDetails extends ArtistSummary {
  /** The 1000px picture, for the banner. */
  pictureXl: string | null;
  link: string;
}

export type RecordType = "album" | "ep" | "single" | "compile";

export interface AlbumSummary {
  /** Deezer album id. */
  id: number;
  title: string;
  cover: string | null;
  artistId: number | null;
  artistName: string;
  /** YYYY-MM-DD, or "" when unknown. */
  releaseDate: string;
  type: RecordType;
  explicit: boolean;
}

export interface Track {
  id: number;
  title: string;
  /** Seconds. */
  duration: number;
  /** Position on the album (1-based); 0 when unknown. */
  position: number;
  disc: number;
  explicit: boolean;
  /** A 30-second preview can be asked for (`/music/preview/:id`). */
  hasPreview: boolean;
  artistId: number | null;
  artistName: string;
  albumId: number | null;
  albumTitle: string;
  cover: string | null;
}

export interface AlbumDetails extends AlbumSummary {
  coverXl: string | null;
  label: string;
  genres: string[];
  tracks: Track[];
  /** Seconds, all tracks. */
  duration: number;
  link: string;
}

export interface SearchResults {
  artists: ArtistSummary[];
  albums: AlbumSummary[];
  tracks: Track[];
}

/* ------------------------------------------------------------------ Lidarr */

/** What Lidarr monitors when an artist is added (Lidarr's own option names). */
export const MONITOR_OPTIONS = [
  { id: "all", label: "Everything", hint: "Every album the metadata profile allows, past and future" },
  { id: "future", label: "New releases only", hint: "Albums released from now on" },
  { id: "latest", label: "Latest album", hint: "The newest album, and nothing else" },
  { id: "first", label: "First album", hint: "The first album, and nothing else" },
  { id: "missing", label: "Missing albums", hint: "Albums with no files yet" },
  { id: "pick", label: "Choose albums", hint: "Tick the albums you want" },
  { id: "none", label: "Nothing yet", hint: "Track the artist; choose albums later" },
] as const;
export type MonitorOption = (typeof MONITOR_OPTIONS)[number]["id"];

export interface LidarrOption {
  id: number;
  name: string;
}

export interface LidarrOptions {
  qualityProfiles: LidarrOption[];
  metadataProfiles: LidarrOption[];
  rootFolders: { path: string; freeSpace: number | null }[];
}

/** Download counts for an artist or album, from Lidarr. */
export interface Downloaded {
  /** Track files on disk. */
  files: number;
  /** Tracks in monitored albums (what Lidarr is trying to get). */
  wanted: number;
  /** Every track Lidarr knows of for this artist. */
  total: number;
  /** Bytes on disk. */
  size: number;
}

export type AlbumState = "downloaded" | "partial" | "wanted" | "unmonitored";

/** An album as Lidarr has it, for an artist in the library. */
export interface LidarrAlbum {
  id: number;
  mbid: string;
  title: string;
  type: string;
  secondaryTypes: string[];
  releaseDate: string;
  cover: string | null;
  monitored: boolean;
  downloaded: Downloaded;
  state: AlbumState;
}

/** A release group from MusicBrainz, for choosing albums before the artist is in Lidarr. */
export interface ReleaseGroup {
  mbid: string;
  title: string;
  type: string;
  secondaryTypes: string[];
  releaseDate: string;
}

export interface QueueItem {
  id: number;
  artistName: string;
  albumTitle: string;
  status: string;
  /** 0–1. */
  progress: number;
  size: number;
  timeLeft: string | null;
  error: string | null;
}

export function albumState(monitored: boolean, d: Downloaded): AlbumState {
  if (d.wanted > 0 && d.files >= d.wanted) return "downloaded";
  if (d.files > 0) return "partial";
  return monitored ? "wanted" : "unmonitored";
}

/** An artist in Lidarr. */
export interface LidarrArtist {
  id: number;
  mbid: string;
  name: string;
  monitored: boolean;
  status: string | null;
  picture: string | null;
  albums: number;
  downloaded: Downloaded;
}

/** The Lidarr side of a catalogue artist. */
export interface ArtistInLidarr {
  mbid: string | null;
  entry: LidarrArtist | null;
  albums: LidarrAlbum[] | null;
  /** Chosen albums are still waiting for Lidarr to list them. */
  settling: boolean;
}

export interface WantedAlbum { id: number; artistName: string; title: string; releaseDate: string; cover: string | null }
export interface Requests { queue: QueueItem[]; wanted: WantedAlbum[]; wantedTotal: number }

export interface LidarrSettings {
  url: string;
  version: string | null;
  qualityProfileId: number | null;
  metadataProfileId: number | null;
  rootFolder: string | null;
  monitor: Exclude<MonitorOption, "pick">;
  searchOnAdd: boolean;
  /** Everyone with a Navidrome account may request music, not only admins. */
  everyone: boolean;
}
export interface GetState {
  admin: boolean;
  connected: boolean;
  /** This person may request music. */
  allowed: boolean;
  /** Admins see all of it; others who may request see only what the request form needs. */
  settings: Partial<LidarrSettings> | null;
}

const EXTRA = "deluxe|expanded|remaster|anniversary|edition|bonus|version|reissue|explicit|feat|ft|with";
const BRACKETS = new RegExp(`\\((?=[^)]*\\b(${EXTRA}))[^)]*\\)|\\[(?=[^\\]]*\\b(${EXTRA}))[^\\]]*\\]`, "gi");
/**
 * For matching names across services: lower case, no accents or punctuation, "and" for "&", no leading "the".
 * Brackets go only when they hold an edition or a guest: "(Deluxe edition)" does, "(Disk 2)" and "(Green Album)" are different records. Letters of every script count.
 */
export function normName(s: string): string {
  const flat = (x: string) => x.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^the /, "");
  return flat(s.replace(BRACKETS, " ")) || flat(s) || s.trim().toLowerCase();
}

const EDITION = /^((super )?deluxe|expanded|remaster(ed)?|anniversary|special edition|bonus|collector s|limited|extended|\d{4} remaster(ed)?|\d+(st|nd|rd|th) anniversary|ep|single)\b/;
const sameButEdition = (a: string, b: string) => (a.startsWith(`${b} `) && EDITION.test(a.slice(b.length + 1))) || (b.startsWith(`${a} `) && EDITION.test(b.slice(a.length + 1)));
const KIND: Record<string, string> = { album: "album", ep: "ep", single: "single", compile: "album" };

/** The release with this title: the same name, or the same but for "Deluxe edition" and the like. Never just a shared beginning ("Kid A" is not "Kid A Mnesia"). */
export function findTitle<T extends { title: string; type: string; secondaryTypes?: string[] }>(list: T[], title: string, type?: string): T | undefined {
  const want = normName(title);
  const rank = (x: T) => (type && x.type.toLowerCase() === KIND[type] ? 0 : 2) + (x.secondaryTypes?.length && type !== "compile" ? 1 : 0);
  const best = (xs: T[]) => [...xs].sort((a, b) => rank(a) - rank(b))[0];
  return best(list.filter((x) => normName(x.title) === want)) ?? best(list.filter((x) => sameButEdition(normName(x.title), want)));
}
