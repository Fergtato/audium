import { Head } from "./detail";
import { useMemo, useState } from "react";
import { Button, Icon, Input, Segmented, usePhone } from "@cortex/ui";
import { api, type AlbumListType, type Song } from "../lib/api";
import { refresh, useAlbumPages, useArtists, usePlaylists, useStarred, useStations } from "../lib/data";
import { useDialog } from "../lib/Dialog";
import { cancelDownloads, removeDownloads, useDownloads } from "../lib/downloads";
import { bytes, longTime, plural } from "../lib/format";
import { useCanGet, useRequests } from "../lib/get";
import { useLibrary } from "../lib/library";

import { useRouter } from "../lib/router";
import { errText, toast } from "../lib/toast";
import { playStation, stopAll, usePlayer } from "../player/engine";
import { openAdd } from "../menu";
import { AlbumCard, ArtistCard, Blank, Failed, Frame, PlayPair, PlaylistCard, Skeletons, Tile, TrackList, useProgressive, useSentinel } from "../ui";

const TABS = [["playlists", "Playlists"], ["albums", "Albums"], ["artists", "Artists"], ["songs", "Songs"]] as const;
export function LibraryPage() {
  const { search, navigate } = useRouter();
  const tab = new URLSearchParams(search).get("tab") ?? "playlists";
  const phone = usePhone();
  const label = TABS.find(([v]) => v === tab)?.[1] ?? "Library";
  return (
    <Frame crumbs={[phone ? "Library" : label]} actions={<Button size="sm" variant="ghost" icon="plus" onClick={() => openAdd([])}>New playlist</Button>}>
      {phone && <div className="mu-chips au-tabs">{TABS.map(([v, l]) => <button key={v} type="button" className="mu-chip" aria-pressed={tab === v} onClick={() => navigate(`/library?tab=${v}`, { replace: true })}>{l}</button>)}</div>}
      {tab === "albums" ? <Albums /> : tab === "artists" ? <Artists /> : tab === "songs" ? <Songs /> : <Playlists />}
    </Frame>
  );
}

function Playlists() {
  const p = usePlaylists(), liked = useStarred(), dl = useDownloads(), st = useStations();
  const can = useCanGet(), reqs = useRequests(can).data;
  const { navigate } = useRouter();
  const Row = ({ to, art, name, sub }: { to: string; art: React.ReactNode; name: string; sub: string }) => (
    <li><a className="au-pick" href={to} onClick={(e) => { e.preventDefault(); navigate(to); }}><span className="au-pick__art">{art}</span><span className="au-pick__text"><strong>{name}</strong><span className="mu-sub">{sub}</span></span><Icon name="chevron-right" size={16} /></a></li>
  );
  return (
    <>
      <ul className="au-list">
        <Row to="/liked" art={<Tile icon="heart" />} name="Liked songs" sub={plural(liked.data?.songs.length ?? 0, "song")} />
        <Row to="/downloads" art={<Tile icon="download" />} name="Downloads" sub={`${plural(Object.keys(dl.items).length, "song")} on this device`} />
        <Row to="/radio" art={<Tile icon="radio" />} name="Radio" sub={plural(st.data?.length ?? 0, "station")} />
        <Row to="/stats" art={<Tile icon="chart" />} name="Your listening" sub="Top artists, albums and songs" />
        {can && <Row to="/get" art={<Tile icon="sparkle" />} name="Get music" sub={reqs?.queue.length ? `${reqs.queue.length} downloading` : "Find and request new music"} />}
      </ul>
      {p.isError ? <Failed error={p.error} retry={() => void p.refetch()} /> : (
        <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Playlists</h2></header>
          {p.data && !p.data.length ? <Blank icon="list" title="No playlists yet"><Button icon="plus" onClick={() => openAdd([])}>New playlist</Button></Blank> : <div className="mu-grid">{p.data ? p.data.map((x) => <PlaylistCard key={x.id} p={x} />) : <Skeletons n={6} />}</div>}
        </section>
      )}
    </>
  );
}

const ALBUM_SORTS: [AlbumListType, string][] = [["alphabeticalByName", "Title"], ["alphabeticalByArtist", "Artist"], ["newest", "Recently added"], ["recent", "Recently played"], ["frequent", "Most played"], ["byYear", "Year"], ["starred", "Saved"], ["random", "Random"]];
function Sort<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <label className="mu-tool"><span className="cx-label">Sort</span><select className="cx-select" value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
}
function Albums() {
  const { search, navigate } = useRouter();
  const sort = (new URLSearchParams(search).get("sort") ?? "alphabeticalByName") as AlbumListType;
  const q = useAlbumPages(sort, sort === "byYear" ? { fromYear: 3000, toYear: 0 } : {});
  const list = q.data?.pages.flat();
  const end = useSentinel(() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }, !!q.hasNextPage);
  if (q.isError) return <Failed error={q.error} retry={() => void q.refetch()} />;
  return (
    <>
      <div className="mu-toolbar"><Sort value={sort} options={ALBUM_SORTS} onChange={(s) => navigate(`/library?tab=albums&sort=${s}`, { replace: true })} /></div>
      {list && !list.length ? <Blank icon="disc" title="No albums here" /> : <div className="mu-grid">{list ? list.map((a) => <AlbumCard key={a.id} a={a} />) : <Skeletons n={18} />}</div>}
      <div ref={end} className="au-sentinel" />
    </>
  );
}
function Artists() {
  const a = useArtists(), liked = useStarred();
  const [f, setF] = useState("");
  const [which, setWhich] = useState("all");
  const followed = new Set(liked.data?.artists.map((x) => x.id));
  const list = (a.data ?? []).filter((x) => (which === "all" ? (x.albumCount ?? 0) > 0 : followed.has(x.id)) && x.name.toLowerCase().includes(f.toLowerCase()));
  const { shown, sentinel } = useProgressive(list, 90);
  if (a.isError) return <Failed error={a.error} retry={() => void a.refetch()} />;
  return (
    <>
      <div className="mu-toolbar au-filter"><Input icon="search" placeholder="Filter artists" value={f} onChange={(e) => setF(e.target.value)} aria-label="Filter artists" /><Segmented size="sm" value={which} onChange={setWhich} options={[{ value: "all", label: "All" }, { value: "followed", label: "Following" }]} /></div>
      {a.data && !list.length ? <Blank icon="user" title={which === "followed" && !f ? "You don't follow anyone yet" : "No artists match"} /> : <div className="mu-grid mu-grid--round">{a.data ? shown.map((x) => <ArtistCard key={x.id} a={x} />) : <Skeletons n={18} round />}</div>}
      {sentinel}
    </>
  );
}
type SongSort = "title" | "artist" | "album" | "created" | "plays" | "played" | "year" | "duration";
const SONG_SORTS: [SongSort, string][] = [["title", "Title"], ["artist", "Artist"], ["album", "Album"], ["created", "Recently added"], ["plays", "Most played"], ["played", "Recently played"], ["year", "Year"], ["duration", "Length"]];
const txt = (a?: string, b?: string) => (a ?? "").localeCompare(b ?? "", undefined, { sensitivity: "base", numeric: true });
const ORDER: Record<SongSort, (a: Song, b: Song) => number> = {
  title: (a, b) => txt(a.title, b.title), artist: (a, b) => txt(a.artist, b.artist) || txt(a.album, b.album) || (a.track ?? 0) - (b.track ?? 0),
  album: (a, b) => txt(a.album, b.album) || (a.discNumber ?? 0) - (b.discNumber ?? 0) || (a.track ?? 0) - (b.track ?? 0), created: (a, b) => (b.created ?? "").localeCompare(a.created ?? ""),
  plays: (a, b) => (b.playCount ?? 0) - (a.playCount ?? 0), played: (a, b) => (b.played ?? "").localeCompare(a.played ?? ""), year: (a, b) => (b.year ?? 0) - (a.year ?? 0), duration: (a, b) => b.duration - a.duration,
};
function Songs() {
  const lib = useLibrary();
  const [sort, setSort] = useState<SongSort>("title");
  const [f, setF] = useState("");
  const list = useMemo(() => {
    const n = f.toLowerCase();
    return lib.songs.filter((s) => !n || `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(n)).sort(ORDER[sort]);
  }, [lib.songs, sort, f]);
  if (!lib.ready) return <Blank icon="music" title={lib.loading ? "Reading your library" : "Couldn't read your library"}>{lib.loading ? `${plural(lib.progress, "song")} so far. This happens once per device.` : "Check the connection and reload."}</Blank>;
  return (
    <>
      <div className="mu-toolbar au-filter"><Input icon="search" placeholder={`Filter ${plural(lib.songs.length, "song")}`} value={f} onChange={(e) => setF(e.target.value)} aria-label="Filter songs" /><Sort value={sort} options={SONG_SORTS} onChange={setSort} /></div>
      <PlayPair songs={list} source={{ label: "All songs", to: "/library?tab=songs" }} />
      {list.length ? <TrackList songs={list} source={{ label: "All songs", to: "/library?tab=songs" }} plays={sort === "plays"} /> : <Blank icon="search" title="No songs match" />}
    </>
  );
}

export function LikedPage() {
  const q = useStarred();
  const songs = useMemo(() => [...(q.data?.songs ?? [])].sort((a, b) => (b.starred ?? "").localeCompare(a.starred ?? "")), [q.data]);
  const source = { label: "Liked songs", to: "/liked" };
  return (
    <Frame crumbs={[{ label: "Library", to: "/library" }, "Liked songs"]}>
      <Head art={<Tile icon="heart" />} kind="Playlist" title="Liked songs" facts={`${plural(songs.length, "song")} · ${longTime(songs.reduce((n, s) => n + s.duration, 0))}`} songs={songs} source={source} />
      {q.isError ? <Failed error={q.error} retry={() => void q.refetch()} /> : q.data && !songs.length ? <Blank icon="heart" title="Nothing liked yet">Press the heart on a song and it's kept here.</Blank> : <TrackList songs={songs} source={source} />}
    </Frame>
  );
}

export function DownloadsPage() {
  const d = useDownloads();
  const dialog = useDialog();
  const songs = useMemo(() => Object.values(d.items).sort((a, b) => b.at - a.at).map((x) => x.song), [d.items]);
  const size = Object.values(d.items).reduce((n, x) => n + x.size, 0);
  const source = { label: "Downloads", to: "/downloads" };
  const left = d.queue.length + (d.active ? 1 : 0);
  return (
    <Frame crumbs={[{ label: "Library", to: "/library" }, "Downloads"]}>
      <Head art={<Tile icon="download" />} kind="On this device" title="Downloads" facts={`${plural(songs.length, "song")} · ${bytes(size)}`} songs={songs} source={source}
        extra={songs.length > 0 && <Button variant="ghost" icon="trash" onClick={async () => { if (await dialog.confirm("Remove every download from this device? Your library isn't changed.", { confirmLabel: "Remove", danger: true })) void removeDownloads(songs.map((s) => s.id)); }}>Remove all</Button>} />
      {left > 0 && <div className="au-hand"><span className="au-spin" /><span><strong>Downloading {plural(left, "song")}</strong><span className="mu-sub">Keep the app open until it's done</span></span><Button size="sm" variant="ghost" onClick={cancelDownloads}>Cancel</Button></div>}
      {!songs.length && !left ? <Blank icon="download" title="No downloads">Choose Download from any song, album or playlist. Downloads play without using the network.</Blank> : <TrackList songs={songs} source={source} />}
      {!window.isSecureContext && <p className="mu-credit">Opened over http, so the app itself still needs your server to start. Over https it opens offline too.</p>}
    </Frame>
  );
}

export function RadioPage() {
  const q = useStations();
  const dialog = useDialog();
  const on = usePlayer((s) => s.station);
  const playing = usePlayer((s) => s.playing);
  const add = async () => {
    const name = await dialog.prompt("Station name");
    if (!name?.trim()) return;
    const url = await dialog.prompt("Stream address", "https://");
    if (!url || !/^https?:\/\/.+/.test(url)) return url ? toast("That isn't a web address") : undefined;
    try { await api.addStation(name.trim(), url.trim()); refresh("stations"); } catch (e) { toast(errText(e)); }
  };
  return (
    <Frame crumbs={[{ label: "Library", to: "/library" }, "Radio"]} actions={<Button size="sm" variant="ghost" icon="plus" onClick={() => void add()}>Add station</Button>}>
      {q.isError ? <Failed error={q.error} retry={() => void q.refetch()} /> : q.data && !q.data.length ? <Blank icon="radio" title="No stations yet"><p>Add an internet radio stream. Navidrome lets admins do this.</p><Button icon="plus" onClick={() => void add()}>Add station</Button></Blank> : (
        <ul className="au-list">{q.data?.map((s) => (
          <li key={s.id} className="au-listrow"><button type="button" className="au-pick" onClick={() => (on?.id === s.id && playing ? stopAll() : playStation(s))}><span className="au-pick__art"><Tile icon={on?.id === s.id && playing ? "pause" : "radio"} /></span><span className="au-pick__text"><strong>{s.name}</strong><span className="mu-sub">{on?.id === s.id && playing ? "Playing now" : s.streamUrl.replace(/^https?:\/\//, "")}</span></span></button>
            <button type="button" className="au-icon" aria-label={`Remove ${s.name}`} onClick={async () => { if (!(await dialog.confirm(`Remove ${s.name}?`, { confirmLabel: "Remove", danger: true }))) return; try { await api.removeStation(s.id); refresh("stations"); } catch (e) { toast(errText(e)); } }}><Icon name="trash" size={18} /></button></li>
        ))}</ul>
      )}
    </Frame>
  );
}

export function StatsPage() {
  const lib = useLibrary();
  const [days, setDays] = useState("all");
  const { navigate } = useRouter();
  const s = useMemo(() => {
    const since = days === "all" ? "" : new Date(Date.now() - Number(days) * 864e5).toISOString();
    const xs = lib.songs.filter((x) => x.playCount && (x.played ?? "") >= since);
    const sum = (key: (x: Song) => string | undefined, by: (x: Song) => { id?: string; name: string; cover?: string }) => {
      const m = new Map<string, { id?: string; name: string; cover?: string; plays: number }>();
      for (const x of xs) { const k = key(x); if (!k) continue; const e = m.get(k) ?? { ...by(x), plays: 0 }; e.plays += x.playCount!; m.set(k, e); }
      return [...m.values()].sort((a, b) => b.plays - a.plays);
    };
    return {
      plays: xs.reduce((n, x) => n + x.playCount!, 0), secs: xs.reduce((n, x) => n + x.playCount! * x.duration, 0), heard: xs.length,
      artists: sum((x) => x.artistId ?? x.artist, (x) => ({ id: x.artistId, name: x.artist ?? "Unknown", cover: x.artistId && `ar-${x.artistId}` })).slice(0, 10),
      albums: sum((x) => x.albumId, (x) => ({ id: x.albumId, name: x.album ?? "", cover: x.coverArt })).slice(0, 12),
      genres: sum((x) => x.genre, (x) => ({ name: x.genre! })).slice(0, 8),
      songs: [...xs].sort((a, b) => b.playCount! - a.playCount!).slice(0, 25),
    };
  }, [lib.songs, days]);
  const max = s.genres[0]?.plays ?? 1;
  return (
    <Frame crumbs={[{ label: "Library", to: "/library" }, "Your listening"]}>
      <Segmented size="sm" className="au-fit" value={days} onChange={setDays} options={[{ value: "30", label: "Last 30 days" }, { value: "365", label: "Last year" }, { value: "all", label: "All time" }]} />
      {!s.plays ? <Blank icon="chart" title={lib.ready ? "No plays yet" : "Reading your library"}>Your top artists, albums and songs show here once you've listened to a few.</Blank> : (
        <>
          <dl className="mu-figures">
            <div><dt className="cx-label">Listened</dt><dd>{longTime(s.secs)}</dd></div><div><dt className="cx-label">Plays</dt><dd>{s.plays.toLocaleString()}</dd></div>
            <div><dt className="cx-label">Songs heard</dt><dd>{s.heard.toLocaleString()}</dd></div><div><dt className="cx-label">Of your library</dt><dd>{Math.round((s.heard / lib.songs.length) * 100)}%</dd></div>
          </dl>
          {days !== "all" && <p className="mu-credit">Songs played in this period, with their all-time play counts. Navidrome keeps a total per song, not each play.</p>}
          <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Top artists</h2></header><div className="mu-grid mu-grid--round au-shelf">{s.artists.map((a) => <ArtistCard key={a.name} a={{ id: a.id ?? "", name: a.name, coverArt: a.cover }} sub={plural(a.plays, "play")} />)}</div></section>
          <div className="au-two">
            <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Top songs</h2></header><TrackList songs={s.songs} source={{ label: "Your top songs", to: "/stats" }} album={false} plays limit={10} /></section>
            <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Genres</h2></header>
              <ul className="au-genrebars">{s.genres.map((g) => <li key={g.name}><button type="button" onClick={() => navigate(`/genre/${encodeURIComponent(g.name)}`)}><span>{g.name}</span><span className="mu-sub">{plural(g.plays, "play")}</span><span className="au-genrebars__bar"><span style={{ width: `${(g.plays / max) * 100}%` }} /></span></button></li>)}</ul></section>
          </div>
          <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Top albums</h2></header><div className="mu-grid au-shelf">{s.albums.map((a) => <AlbumCard key={a.id} a={{ id: a.id!, name: a.name, artist: "", coverArt: a.cover, songCount: 0, duration: 0 }} sub={plural(a.plays, "play")} />)}</div></section>
        </>
      )}
    </Frame>
  );
}
