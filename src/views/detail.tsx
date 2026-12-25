import { useMemo, useState, type ReactNode } from "react";
import { Button, Toggle, Modal, Input, OverflowMenu, usePhone } from "@cortex/ui";
import { api, getSession, type Album, type Song } from "../lib/api";
import { queryClient, refresh, setLiked, useAlbum, useAlbumPages, useArtist, useArtistInfo, useLiked, usePlaylist, useTopSongs } from "../lib/data";
import { download, removeDownloads, useDownloads } from "../lib/downloads";
import { longTime, plural } from "../lib/format";
import { buildMixes, genresOf, getSongs, radioFor, useLibrary } from "../lib/library";
import { useRouter } from "../lib/router";
import { errText, toast } from "../lib/toast";
import { playLater, playSongs, type Source } from "../player/engine";
import { openAdd, openMenu } from "../menu";
import { MissingAlbums } from "./get";
import { AlbumCard, ArtistCard, Blank, Cover, Failed, Frame, Mosaic, PlayPair, Shelf, Skeletons, TrackList, TrackRow, artistTo, albumTo, moved, playlistTo, useReorder, useSentinel } from "../ui";

function DownloadBtn({ songs }: { songs: Song[] }) {
  const d = useDownloads();
  if (!songs.length) return null;
  const done = songs.filter((s) => d.items[s.id]).length;
  const wait = new Set([...d.queue.map((s) => s.id), d.active]);
  const busy = songs.some((s) => wait.has(s.id));
  const all = done === songs.length;
  return <Button variant="ghost" icon={all ? "check" : "download"} className={all ? "is-saved" : ""} onClick={() => (all ? void removeDownloads(songs.map((s) => s.id)).then(() => toast("Downloads removed")) : download(songs))}>{all ? "Downloaded" : busy ? `${done} of ${songs.length}` : "Download"}</Button>;
}

/** The header of an album, playlist or mix: artwork, title, facts, play buttons. */
export function Head({ art, kind, title, facts, by, songs, source, extra, about }: { art: ReactNode; kind: string; title: string; facts?: ReactNode; by?: ReactNode; about?: string; songs: Song[]; source: Source; extra?: ReactNode }) {
  return (
    <section className="mu-album">
      <span className="mu-album__cover">{art}</span>
      <div className="mu-album__body">
        <span className="cx-label">{kind}</span>
        <h1 className="mu-album__title">{title}</h1>
        <span className="mu-album__facts">{by}{about && <span className="au-about">{about}</span>}{facts && <span className="mu-sub">{facts}</span>}</span>
        <PlayPair songs={songs} source={source} extra={extra} />
      </div>
    </section>
  );
}

export function AlbumPage({ id }: { id: string }) {
  const q = useAlbum(id);
  const a = q.data;
  const { navigate } = useRouter();
  const saved = useLiked("album", a);
  const more = useArtist(a?.artistId ?? "");
  if (q.isError) return <Frame crumbs={[{ label: "Library", to: "/library?tab=albums" }, "Album"]}><Failed error={q.error} retry={() => void q.refetch()} /></Frame>;
  if (!a) return <Frame crumbs={[{ label: "Library", to: "/library?tab=albums" }, "Album"]}><section className="mu-album"><span className="mu-album__cover"><span className="mu-skel mu-skel--cover" /></span></section></Frame>;
  const songs = a.song!;
  const source = { label: a.name, to: albumTo(a.id) };
  const kind = a.isCompilation ? "Compilation" : a.releaseTypes?.[0] ?? (songs.length === 1 ? "Single" : "Album");
  const others = more.data?.album?.filter((x) => x.id !== id);
  return (
    <Frame crumbs={[{ label: "Library", to: "/library?tab=albums" }, a.name]}>
      <Head art={<Cover id={a.coverArt} size={800} icon="disc" />} kind={kind} title={a.name} songs={songs} source={source}
        by={a.artistId ? <button type="button" className="mu-link mu-album__artist" onClick={() => navigate(artistTo(a.artistId!))}>{a.artist}</button> : <span className="mu-album__artist">{a.artist}</span>}
        facts={[a.year, plural(songs.length, "song"), longTime(a.duration), a.genres?.map((g) => g.name).slice(0, 3).join(", ")].filter(Boolean).join(" · ")}
        extra={<><Button variant="ghost" icon="heart" aria-pressed={saved} className={saved ? "is-saved is-fillicon" : ""} aria-label={saved ? "Remove from your library" : "Save to your library"} onClick={() => void setLiked("album", a.id, !saved)} /><DownloadBtn songs={songs} /><Button variant="ghost" icon="more" aria-label="More" onClick={(e) => openMenu({ kind: "album", album: a, at: e.currentTarget })} /></>} />
      <TrackList songs={songs} source={source} numbered album={false} artist={songs.some((s) => s.artist !== a.artist)} />
      {!!a.recordLabels?.length && <p className="mu-credit">{a.recordLabels.map((l) => l.name).join(", ")}</p>}
      <Shelf title={`More from ${a.artist}`} items={others} to={a.artistId && artistTo(a.artistId)} render={(x: Album) => <AlbumCard key={x.id} a={x} sub={x.year} />} />
    </Frame>
  );
}

const clean = (html?: string) => (html ? (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").replace(/Read more on Last\.fm.*$/s, "").trim() : "");
export function ArtistPage({ id }: { id: string }) {
  const q = useArtist(id), info = useArtistInfo(id), lib = useLibrary();
  const a = q.data;
  const top = useTopSongs(a?.name);
  const on = useLiked("artist", a);
  const [all, setAll] = useState(false);
  const [read, setRead] = useState(false);
  const mine = useMemo(() => lib.songs.filter((s) => s.artistId === id || s.artists?.some((x) => x.id === id)), [lib.songs, id]);
  const popular = useMemo(() => {
    const ids = new Set(top.data?.map((s) => s.id));
    return [...(top.data ?? []), ...mine.filter((s) => !ids.has(s.id)).sort((x, y) => (y.playCount ?? 0) - (x.playCount ?? 0) || +!!y.starred - +!!x.starred)].slice(0, 20);
  }, [top.data, mine]);
  if (q.isError) return <Frame crumbs={[{ label: "Library", to: "/library?tab=artists" }, "Artist"]}><Failed error={q.error} retry={() => void q.refetch()} /></Frame>;
  const albums = [...(a?.album ?? [])].sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
  const own = albums.filter((x) => x.artistId === id), feat = albums.filter((x) => x.artistId !== id);
  const isShort = (x: Album) => x.releaseTypes?.some((t) => /single|ep/i.test(t)) || (!x.releaseTypes?.length && x.songCount <= 3);
  const source = { label: a?.name ?? "", to: artistTo(id) };
  const bio = clean(info.data?.biography);
  const wash = a?.coverArt ?? `ar-${id}`;
  return (
    <Frame crumbs={[{ label: "Library", to: "/library?tab=artists" }, a?.name ?? "Artist"]}>
      <section className="mu-artist">
        <span className="mu-artist__wash au-washbox" aria-hidden><Cover id={wash} size={200} /></span>
        <span className="mu-artist__portrait"><Cover id={wash} size={500} round icon="user" /></span>
        <div className="mu-artist__body">
          <span className="cx-label">Artist</span>
          <h1 className="mu-artist__name">{a?.name ?? " "}</h1>
          <span className="mu-sub">{[plural(own.length, "release"), mine.length ? plural(mine.length, "song") : null, mine.length ? plural(mine.reduce((n, s) => n + (s.playCount ?? 0), 0), "play") : null].filter(Boolean).join(" · ")}</span>
          <PlayPair songs={popular.length ? [...popular, ...mine.filter((s) => !popular.includes(s))] : []} source={source} extra={a && <>
            <Button variant="ghost" icon="heart" className={on ? "is-saved is-fillicon" : ""} aria-pressed={on} onClick={() => void setLiked("artist", id, !on)}>{on ? "Following" : "Follow"}</Button>
            <Button variant="ghost" icon="radio" disabled={!popular.length} onClick={() => void playLater(radioFor(popular[0]).then((r) => [popular[0], ...r]), { source: { label: `${a.name} radio` }, shuffle: false })}>Radio</Button></>} />
        </div>
      </section>
      {popular.length > 0 && <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Popular</h2>{popular.length > 5 && <Button size="sm" variant="ghost" iconRight={all ? "arrow-up" : "chevron-down"} onClick={() => setAll(!all)}>{all ? "Show less" : "Show more"}</Button>}</header><TrackList songs={popular} source={source} artist={false} plays limit={all ? 20 : 5} /></section>}
      <Shelf title="Albums" items={a ? own.filter((x) => !isShort(x)) : undefined} loading={q.isPending} render={(x) => <AlbumCard key={x.id} a={x} sub={x.year} />} />
      <Shelf title="Singles and EPs" items={own.filter(isShort)} render={(x) => <AlbumCard key={x.id} a={x} sub={x.year} />} />
      <MissingAlbums name={a?.name} />
      <Shelf title="Appears on" items={feat} render={(x) => <AlbumCard key={x.id} a={x} />} />
      <Shelf title="Fans also like" round items={info.data?.similarArtist?.filter((x) => x.id)} render={(x) => <ArtistCard key={x.id} a={x} />} />
      {bio && <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">About</h2></header><p className={`au-bio${read ? "" : " is-cut"}`}>{bio}</p>{bio.length > 320 && <Button size="sm" variant="ghost" className="au-fit" onClick={() => setRead(!read)}>{read ? "Show less" : "Read more"}</Button>}</section>}
    </Frame>
  );
}

export function PlaylistPage({ id }: { id: string }) {
  const q = usePlaylist(id);
  const phone = usePhone();
  const [editing, setEditing] = useState(false);
  const [order, setOrder] = useState(false);
  const p = q.data;
  const songs = p?.entry ?? [];
  const mine = !!p && p.owner === getSession()?.user && !p.readonly;
  const put = (entry: Song[]) => queryClient.setQueryData(["playlist", id], { ...p!, entry, songCount: entry.length, duration: entry.reduce((n, s) => n + s.duration, 0) });
  const save = async (entry: Song[], write: () => Promise<unknown>) => { put(entry); try { await write(); refresh("playlists"); } catch (e) { toast(errText(e)); refresh("playlist"); } };
  const { list, grip } = useReorder((a, b) => { if (b < 0 || b >= songs.length) return; const next = moved(songs, a, b); void save(next, () => api.setPlaylistSongs(id, next.map((s) => s.id))); });
  if (q.isError) return <Frame crumbs={[{ label: "Library", to: "/library" }, "Playlist"]}><Failed error={q.error} retry={() => void q.refetch()} /></Frame>;
  if (!p) return <Frame crumbs={[{ label: "Library", to: "/library" }, "Playlist"]}><section className="mu-album"><span className="mu-album__cover"><span className="mu-skel mu-skel--cover" /></span></section></Frame>;
  const source = { label: p.name, to: playlistTo(id) };
  const remove = (i: number) => void save(songs.filter((_, k) => k !== i), () => api.updatePlaylist(id, { songIndexToRemove: [i] }));
  const suggestions = mine ? <Suggest songs={songs} add={(s) => void save([...songs, s], () => api.updatePlaylist(id, { songIdToAdd: [s.id] }))} /> : null;
  return (
    <Frame crumbs={[{ label: "Library", to: "/library" }, p.name]} actions={mine ? (phone ? <OverflowMenu items={[{ label: "Edit details", icon: "pencil", onSelect: () => setEditing(true) }, { label: order ? "Finish reordering" : "Reorder songs", icon: "grip", onSelect: () => setOrder(!order) }]} /> : <><Button size="sm" variant="ghost" icon="grip" aria-pressed={order} onClick={() => setOrder(!order)}>{order ? "Done" : "Reorder"}</Button><Button size="sm" variant="ghost" icon="pencil" onClick={() => setEditing(true)}>Edit</Button></>) : undefined}>
      <Head art={<Cover id={p.coverArt} size={600} icon="list" />} kind={p.public ? "Public playlist" : "Playlist"} title={p.name} about={p.comment} songs={songs} source={source} facts={[p.owner !== getSession()?.user && p.owner, plural(songs.length, "song"), longTime(p.duration)].filter(Boolean).join(" · ")}
        extra={<><DownloadBtn songs={songs} /><Button variant="ghost" icon="more" aria-label="More" onClick={(e) => openMenu({ kind: "playlist", playlist: p, at: e.currentTarget })} /></>} />
      {order && <div className="au-hand"><span><strong>Drag songs into order</strong><span className="mu-sub">Saved as you go</span></span><Button size="sm" variant="primary" onClick={() => setOrder(false)}>Done</Button></div>}
      {!songs.length ? <Blank icon="list" title="This playlist is empty">Add songs from any song's menu{mine ? ", or from the suggestions below." : "."}</Blank> : (
        <ol className="mu-tracks" ref={list}>{songs.map((s, i) => <TrackRow key={`${s.id}-${i}`} ri={i} song={s} onPlay={() => playSongs(songs, { start: i, source })} grip={order ? grip(i) : undefined} onRemove={mine ? () => remove(i) : undefined} removeLabel="Remove from this playlist" />)}</ol>
      )}
      {suggestions}
      {editing && <EditPlaylist p={{ id, name: p.name, comment: p.comment ?? "", public: !!p.public }} onClose={() => setEditing(false)} />}
    </Frame>
  );
}
function Suggest({ songs, add }: { songs: Song[]; add: (s: Song) => void }) {
  const lib = useLibrary();
  const [seed, setSeed] = useState(0);
  const picks = useMemo(() => {
    const have = new Set(songs.map((s) => s.id)), g = new Set(songs.flatMap(genresOf)), ar = new Set(songs.map((s) => s.artistId));
    return lib.songs.filter((s) => !have.has(s.id)).map((s) => ({ s, v: Math.random() * 2 + (genresOf(s).some((x) => g.has(x)) ? 2 : 0) + (ar.has(s.artistId) ? 1 : 0) + (s.starred ? 0.6 : 0) })).sort((a, b) => b.v - a.v).slice(0, 5).map((x) => x.s);
  }, [lib.ready, songs.length, seed]);
  if (!picks.length) return null;
  return (
    <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Suggested songs</h2><Button size="sm" variant="ghost" icon="refresh" onClick={() => setSeed(seed + 1)}>Refresh</Button></header>
      <ol className="mu-tracks">{picks.map((s) => <TrackRow key={s.id} song={s} onPlay={() => playSongs([s], { source: { label: "Suggested songs" } })} grip={<Button size="sm" className="au-addbtn" onClick={() => add(s)}>Add</Button>} />)}</ol></section>
  );
}
function EditPlaylist({ p, onClose }: { p: { id: string; name: string; comment: string; public: boolean }; onClose: () => void }) {
  const [v, set] = useState(p);
  const save = async () => { if (!v.name.trim()) return; try { await api.updatePlaylist(p.id, { name: v.name.trim(), comment: v.comment, public: v.public }); refresh("playlist", "playlists"); onClose(); } catch (e) { toast(errText(e)); } };
  return (
    <Modal open onClose={onClose} size="sm" title="Edit playlist" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => void save()}>Save</Button></>}>
      <div className="au-add"><Input label="Name" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} /><Input label="Description" value={v.comment} onChange={(e) => set({ ...v, comment: e.target.value })} /><Toggle label="Other people on this server can see it" checked={v.public} onChange={(x) => set({ ...v, public: x })} /></div>
    </Modal>
  );
}

export function MixPage({ id }: { id: string }) {
  const lib = useLibrary();
  const m = useMemo(() => buildMixes(lib.songs).find((x) => x.id === id), [lib.ready, lib.songs.length, id]);
  if (!m) return <Frame crumbs={["Mix"]}><Blank icon="sparkle" title={lib.loading ? "Making your mix" : "This mix isn't here today"}>Mixes change every day as you listen.</Blank></Frame>;
  const source = { label: m.name, to: `/mix/${id}` };
  const songs = m.songs;
  return (
    <Frame crumbs={[{ label: "Home", to: "/" }, m.name]}>
      <Head art={<Mosaic songs={songs} icon={m.icon} />} kind="Made for you" title={m.name} about={m.about} facts={`${plural(songs.length, "song")} · ${longTime(songs.reduce((n, s) => n + s.duration, 0))}`} songs={songs} source={source} extra={<><DownloadBtn songs={songs} /><Button variant="ghost" icon="plus" onClick={() => openAdd(songs, m.name)}>Save as playlist</Button></>} />
      <TrackList songs={songs} source={source} />
    </Frame>
  );
}

export function GenrePage({ name }: { name: string }) {
  const q = useAlbumPages("byGenre", { genre: name });
  const lib = useLibrary();
  const songs = useMemo(() => getSongs().filter((s) => genresOf(s).includes(name)), [lib.ready, lib.songs.length, name]);
  const end = useSentinel(() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }, !!q.hasNextPage);
  const popular = useMemo(() => [...songs].sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0)), [songs]);
  const source = { label: name, to: `/genre/${encodeURIComponent(name)}` };
  return (
    <Frame crumbs={[{ label: "Search", to: "/search" }, name]}>
      <Head art={<Mosaic songs={songs} />} kind="Genre" title={name} facts={plural(songs.length, "song")} songs={popular} source={source} />
      {popular.length > 0 && <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Songs</h2></header><TrackList songs={popular} source={source} limit={8} /></section>}
      <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Albums</h2></header><div className="mu-grid">{q.data ? q.data.pages.flat().map((a) => <AlbumCard key={a.id} a={a} />) : <Skeletons />}</div><div ref={end} className="au-sentinel" /></section>
    </Frame>
  );
}
