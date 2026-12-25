import { useState } from "react";
import { Button, Icon, Input, Menu, MenuItem, MenuSeparator, Modal } from "@cortex/ui";
import { api, getSession, type Album, type Playlist, type Song } from "./lib/api";
import { addToPlaylist, createPlaylist, getAlbum, getPlaylist, isLiked, refresh, setLiked, setRating, usePlaylists, useRating } from "./lib/data";
import { useDialog } from "./lib/Dialog";
import { download, isDownloaded, removeDownloads } from "./lib/downloads";
import { bytes, clock, plural } from "./lib/format";
import { radioFor } from "./lib/library";
import { useRouter } from "./lib/router";
import { createStore, useStore } from "./lib/store";
import { errText, toast } from "./lib/toast";
import { addToQueue, playLater, playNext } from "./player/engine";
import { closePlayer } from "./player/open";
import { Cover } from "./ui";

/* One menu for songs, albums and playlists, opened from anywhere. */
type At = HTMLElement | { x: number; y: number };
type Req =
  | { kind: "songs"; songs: Song[]; at: At; onRemove?: () => void; removeLabel?: string }
  | { kind: "album"; album: Album; at: At }
  | { kind: "playlist"; playlist: Playlist; at: At };
const store = createStore<{ req: Req | null; add: { songs: Song[]; name?: string } | null; info: Song | null }>({ req: null, add: null, info: null });
export const openMenu = (req: Req) => store.set({ req });
export const openAdd = (songs: Song[], name?: string) => store.set({ add: { songs, name } });
const close = () => store.set({ req: null });

export async function copyText(text: string, done: string) {
  try {
    if (navigator.share && matchMedia("(hover: none)").matches) return void (await navigator.share({ url: text }).catch(() => {}));
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    else { const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
    toast(done);
  } catch { toast(text); }
}
async function share(id: string) {
  try { await copyText(await api.share(id), "Public link copied"); } catch (e) { toast(/disabled|not implemented|501|410|404/i.test(errText(e)) ? "Sharing is turned off in Navidrome" : errText(e)); }
}

export function Menus() {
  const { req, add, info } = useStore(store, (s) => s);
  const { navigate } = useRouter();
  const dialog = useDialog();
  const go = (to: string) => { close(); closePlayer(); navigate(to); };
  const run = (f: () => unknown) => () => { close(); void f(); };
  const withSongs = async (f: (s: Song[]) => void) => {
    const r = req!;
    close();
    try { f(r.kind === "songs" ? r.songs : r.kind === "album" ? (await getAlbum(r.album.id)).song! : (await getPlaylist(r.playlist.id)).entry!); } catch (e) { toast(errText(e)); }
  };
  const one = req?.kind === "songs" && req.songs.length === 1 ? req.songs[0] : null;
  const anchor = req ? (req.at instanceof HTMLElement ? req.at : new DOMRect(req.at.x, req.at.y, 0, 0)) : null;
  const head = one ? { id: one.coverArt, t: one.title, s: [one.artist, one.album].filter(Boolean).join(" · ") }
    : req?.kind === "album" ? { id: req.album.coverArt, t: req.album.name, s: req.album.artist }
    : req?.kind === "playlist" ? { id: req.playlist.coverArt, t: req.playlist.name, s: plural(req.playlist.songCount, "song") } : null;
  const mine = req?.kind === "playlist" && req.playlist.owner === getSession()?.user && !req.playlist.readonly;
  const albumId = one?.albumId, artistId = one?.artistId ?? (req?.kind === "album" ? req.album.artistId : undefined);
  return (
    <>
      <Menu open={!!req} onClose={close} anchor={anchor} placement="bottom-end" aria-label="Actions" className="au-menu">
        {head && <div className="au-menu__head"><span className="au-menu__art"><Cover id={head.id} size={96} /></span><span><strong>{head.t}</strong><span className="mu-sub">{head.s}</span></span></div>}
        <MenuItem icon="next" onClick={() => void withSongs(playNext)}>Play next</MenuItem>
        <MenuItem icon="queue" onClick={() => void withSongs(addToQueue)}>Add to queue</MenuItem>
        <MenuItem icon="plus" onClick={() => void withSongs((s) => openAdd(s))}>Add to playlist</MenuItem>
        {one && <MenuItem icon="heart" onClick={run(() => setLiked("song", one.id, !isLiked("song", one)))}>{isLiked("song", one) ? "Remove from Liked songs" : "Add to Liked songs"}</MenuItem>}
        {req?.kind === "album" && <MenuItem icon="heart" onClick={run(() => setLiked("album", req.album.id, !isLiked("album", req.album)))}>{isLiked("album", req.album) ? "Remove from your library" : "Save to your library"}</MenuItem>}
        {one && <MenuItem icon="radio" onClick={run(() => playLater(radioFor(one).then((r) => [one, ...r]), { source: { label: `${one.title} radio` }, shuffle: false }))}>Start song radio</MenuItem>}
        <MenuSeparator />
        {albumId && <MenuItem icon="disc" onClick={() => go(`/album/${albumId}`)}>Go to album</MenuItem>}
        {artistId && <MenuItem icon="user" onClick={() => go(`/artist/${artistId}`)}>Go to artist</MenuItem>}
        {one && isDownloaded(one.id) ? <MenuItem icon="trash" onClick={run(() => removeDownloads([one.id]))}>Remove download</MenuItem> : <MenuItem icon="download" onClick={() => void withSongs(download)}>Download to this device</MenuItem>}
        {req && <MenuItem icon="share" onClick={run(() => share(one?.id ?? (req.kind === "album" ? req.album.id : req.kind === "playlist" ? req.playlist.id : "")))}>Share public link</MenuItem>}
        {one && <MenuItem icon="info" onClick={run(() => store.set({ info: one }))}>Song details</MenuItem>}
        {req?.kind === "songs" && req.onRemove && <><MenuSeparator /><MenuItem icon="minus" danger onClick={run(req.onRemove)}>{req.removeLabel ?? "Remove"}</MenuItem></>}
        {mine && req?.kind === "playlist" && (
          <><MenuSeparator /><MenuItem icon="trash" danger onClick={run(async () => {
            const p = req.playlist;
            if (!(await dialog.confirm(`Delete “${p.name}”? The songs stay in your library.`, { confirmLabel: "Delete", danger: true }))) return;
            try { await api.deletePlaylist(p.id); refresh("playlists"); toast("Playlist deleted"); if (location.pathname === `/playlist/${p.id}`) navigate("/library", { replace: true }); } catch (e) { toast(errText(e)); }
          })}>Delete playlist</MenuItem></>
        )}
      </Menu>
      {add && <AddTo songs={add.songs} name={add.name} onClose={() => store.set({ add: null })} />}
      {info && <Info song={info} onClose={() => store.set({ info: null })} />}
    </>
  );
}

function AddTo({ songs, name: suggested, onClose }: { songs: Song[]; name?: string; onClose: () => void }) {
  const lists = (usePlaylists().data ?? []).filter((p) => p.owner === getSession()?.user && !p.readonly);
  const [name, setName] = useState(suggested ?? "");
  const [q, setQ] = useState("");
  const make = async () => { const n = name.trim(); if (!n) return; onClose(); try { await createPlaylist(n, songs); } catch (e) { toast(errText(e)); } };
  return (
    <Modal open onClose={onClose} size="sm" title="Add to playlist" subtitle={songs.length === 1 ? songs[0].title : songs.length ? plural(songs.length, "song") : "An empty playlist"}>
      <div className="au-add">
        <form className="au-add__new" onSubmit={(e) => { e.preventDefault(); void make(); }}>
          <Input placeholder="New playlist name" value={name} onChange={(e) => setName(e.target.value)} aria-label="New playlist name" />
          <Button variant="primary" type="submit" disabled={!name.trim()}>Create</Button>
        </form>
        {songs.length > 0 && lists.length > 8 && <Input icon="search" placeholder="Find a playlist" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a playlist" />}
        {songs.length > 0 && (
          <ul className="au-add__list">
            {lists.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).map((p) => (
              <li key={p.id}><button type="button" className="au-pick" onClick={() => { onClose(); void addToPlaylist(p.id, p.name, songs); }}><span className="au-pick__art"><Cover id={p.coverArt} size={96} icon="list" /></span><span className="au-pick__text"><strong>{p.name}</strong><span className="mu-sub">{plural(p.songCount, "song")}</span></span><Icon name="plus" size={16} /></button></li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

export function Stars({ song }: { song: Song }) {
  const r = useRating(song);
  return <span className="au-stars" role="group" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={`au-icon${n <= r ? " is-on" : ""}`} aria-label={`${n} star${n > 1 ? "s" : ""}`} aria-pressed={n === r} onClick={() => void setRating(song.id, n === r ? 0 : n)}><Icon name="star" size={18} className={n <= r ? "is-fill" : undefined} /></button>)}</span>;
}
function Info({ song: s, onClose }: { song: Song; onClose: () => void }) {
  const rows: [string, string | undefined][] = [
    ["Artist", s.artist], ["Album", s.album], ["Year", s.year ? String(s.year) : undefined], ["Genre", s.genres?.map((g) => g.name).join(", ") || s.genre], ["Length", clock(s.duration)],
    ["Format", [s.suffix?.toUpperCase(), s.bitRate ? `${s.bitRate} kbps` : "", s.bitDepth ? `${s.bitDepth}-bit` : "", s.samplingRate ? `${s.samplingRate / 1000} kHz` : ""].filter(Boolean).join(" · ")],
    ["Size", s.size ? bytes(s.size) : undefined], ["BPM", s.bpm ? String(s.bpm) : undefined], ["Plays", String(s.playCount ?? 0)], ["Last played", s.played ? new Date(s.played).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : undefined],
  ];
  return <Modal open onClose={onClose} size="sm" title={s.title}><dl className="au-info"><div><dt className="cx-label">Rating</dt><dd><Stars song={s} /></dd></div>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="cx-label">{k}</dt><dd>{v}</dd></div>)}</dl></Modal>;
}
