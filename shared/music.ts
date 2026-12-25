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

// brackets that only name an edition or a guest; "(Disk 2)", "(Green Album)" and "(Taylor's Version)" are records of their own
const EXTRA = /\b(deluxe|expanded|remaster(ed)?|anniversary|edition|bonus|reissue|explicit|feat|ft)\b/i;

const flat = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the /, "");

/**
 * For matching names across services: lower case, no accents or punctuation, "and" for "&", no leading "the", no
 * "(Deluxe Edition)" or "(feat. …)". Letters of every script count.
 */
export function normName(s: string): string {
  return flat(s.replace(/\([^)]*\)|\[[^\]]*\]/g, (b) => (EXTRA.test(b) ? " " : b))) || flat(s) || s.trim().toLowerCase();
}

const EDITION = /^((super )?deluxe|expanded|remaster(ed)?|special edition|bonus|limited edition|\d{4} remaster(ed)?|(\d+(st|nd|rd|th) )?anniversary|ep|single)\b/;
const isEditionOf = (long: string, short: string) => long.startsWith(`${short} `) && EDITION.test(long.slice(short.length + 1));

/**
 * The release with this title: the same name, else the same but for "Deluxe Edition" and the like. Never just a shared
 * beginning, which would download the wrong record ("Kid A" isn't "Kid A Mnesia"). Between equals, the asked-for type
 * and a plain release (not live, not a compilation unless asked for) win.
 */
export function findTitle<T extends { title: string; type: string; secondaryTypes?: string[] }>(list: T[], title: string, type?: string): T | undefined {
  const want = normName(title);
  // Deezer's "compile" is an album marked as a compilation elsewhere
  const kind = type === "compile" ? "album" : type;
  const rank = (x: T) => (kind && x.type.toLowerCase() === kind ? 0 : 2) + (!!x.secondaryTypes?.length === (type === "compile") ? 0 : 1);
  const best = (xs: T[]) => [...xs].sort((a, b) => rank(a) - rank(b))[0];
  return (
    best(list.filter((x) => flat(x.title) === flat(title))) ??
    best(list.filter((x) => normName(x.title) === want)) ??
    best(list.filter((x) => isEditionOf(normName(x.title), want) || isEditionOf(want, normName(x.title))))
  );
}
