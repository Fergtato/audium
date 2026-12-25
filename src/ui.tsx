import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPE, type ReactNode, type TouchEvent as RTE } from "react";
import { Button, Icon, TopBar, usePhone, type IconName } from "@cortex/ui";
import { coverUrl, type Album, type Artist, type Playlist, type Song } from "./lib/api";
import { getAlbum, getPlaylist, setLiked, useLiked } from "./lib/data";
import { useDownloads } from "./lib/downloads";
import { clock, plural } from "./lib/format";
import { useRouter } from "./lib/router";
import { addToQueue, playLater, playSongs, toggle, useCurrent, usePlayer, type Source } from "./player/engine";
import { openMenu } from "./menu";

/* ---------------------------------------------------------------- frame */

const scrolls = new Map<string, number>();
export type Crumb = string | { label: string; to: string };
const ROOTS = new Set(["/", "/search", "/library"]);

/** Top bar and scrolling page. Remembers each address's scroll position. */
export function Frame({ crumbs, actions, children }: { crumbs: Crumb[]; actions?: ReactNode; children: ReactNode }) {
  const { path, search, navigate, canGoBack } = useRouter();
  const phone = usePhone();
  const ref = useRef<HTMLDivElement>(null);
  const key = path + (path === "/search" ? "" : search);
  const parent = [...crumbs].reverse().find((c): c is { label: string; to: string } => typeof c === "object");
  const last = crumbs[crumbs.length - 1];
  const title = typeof last === "string" ? last : last?.label;
  useEffect(() => { document.title = title && title !== "Audium" ? `${title} · Audium` : "Audium"; }, [title]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove("cx-enter"); void el.offsetWidth; el.classList.add("cx-enter");
  }, [path]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = scrolls.get(key) ?? 0;
    el.scrollTop = target;
    let tries = 0;
    const timer = target ? window.setInterval(() => { if (el.scrollTop >= target - 2 || ++tries > 24) return clearInterval(timer); el.scrollTop = target; }, 50) : 0;
    const on = () => scrolls.set(key, el.scrollTop);
    const stop = () => clearInterval(timer);
    el.addEventListener("scroll", on, { passive: true });
    el.addEventListener("touchstart", stop, { passive: true });
    el.addEventListener("wheel", stop, { passive: true });
    return () => { stop(); el.removeEventListener("scroll", on); el.removeEventListener("touchstart", stop); el.removeEventListener("wheel", stop); };
  }, [key]);
  return (
    <>
      <TopBar
        crumbs={crumbs.map((c, i) => typeof c === "string" || i === crumbs.length - 1 ? (typeof c === "string" ? c : c.label) : (
          <a key={i} href={c.to} className="cx-crumb-link" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navigate(c.to); }}>{c.label}</a>
        ))}
        actions={actions}
        lead={!ROOTS.has(path) && (phone || canGoBack) ? <Button className="cx-top__back" variant="ghost" size="sm" icon="chevron-left" aria-label="Back" onClick={() => (canGoBack ? history.back() : navigate(parent?.to ?? "/"))} /> : undefined}
      >
        <span key={path} className="cx-top__scan" aria-hidden />
      </TopBar>
      <div ref={ref} className="cx-canvas"><div className="mu-root">{children}</div></div>
    </>
  );
}

/* --------------------------------------------------------------- covers */

export function Cover({ id, size = 300, round, icon = "music", src: given }: { id?: string; size?: number; round?: boolean; icon?: IconName; src?: string | null }) {
  const src = given ?? coverUrl(id, size);
  const [state, setState] = useState<{ src: string | null; s: "" | "ok" | "bad" }>({ src: null, s: "" });
  const s = state.src === src ? state.s : "";
  return (
    <span className={`mu-cover${round ? " is-round" : ""}${s === "ok" ? " is-loaded" : ""}`}>
      {src && s !== "bad" ? (
        <img key={src} src={src} alt="" loading="lazy" decoding="async" draggable={false} ref={(el) => { if (el?.complete && el.naturalWidth && s !== "ok") setState({ src, s: "ok" }); }} onLoad={() => setState({ src, s: "ok" })} onError={() => setState({ src, s: "bad" })} />
      ) : (
        <span className="mu-cover__ph" aria-hidden><Icon name={icon} size={22} /></span>
      )}
    </span>
  );
}
/** Artwork for things with no cover: a mix, liked songs, downloads. */
export function Tile({ icon, seed = "", children }: { icon: IconName; seed?: string; children?: ReactNode }) {
  let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 360;
  return <span className="mu-cover au-tile" style={{ "--tile-turn": `${h}deg` } as CSSProperties}>{children}<Icon name={icon} size={24} /></span>;
}
/** Four covers in one square. */
export function Mosaic({ songs, icon = "music" }: { songs: Song[]; icon?: IconName }) {
  const ids = [...new Set(songs.map((s) => s.coverArt).filter(Boolean))].slice(0, 4) as string[];
  if (ids.length < 4) return ids[0] ? <Cover id={ids[0]} /> : <Tile icon={icon} />;
  return <span className="au-mosaic">{ids.map((id) => <Cover key={id} id={id} size={200} />)}</span>;
}

/* ------------------------------------------------------------- pressing */

/** Right click, or a long press on touch (iOS has no context menu event). Swallows the click that follows. */
export function useHold(run: (at: { x: number; y: number }) => void) {
  const timer = useRef(0);
  const from = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  return {
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!held.current) run({ x: e.clientX, y: e.clientY }); },
    onTouchStart: (e: RTE) => {
      const t = e.touches[0];
      from.current = { x: t.clientX, y: t.clientY };
      held.current = false;
      cancel();
      timer.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(8); run(from.current); }, 480);
    },
    onTouchMove: (e: RTE) => { const t = e.touches[0]; if (Math.hypot(t.clientX - from.current.x, t.clientY - from.current.y) > 9) cancel(); },
    onTouchEnd: (e: RTE) => { cancel(); if (held.current) { e.preventDefault(); setTimeout(() => (held.current = false), 50); } },
    onTouchCancel: cancel,
  };
}

/* ---------------------------------------------------------------- cards */

function Card({ to, round, art, title, sub, onPlay, onMenu }: { to: string; round?: boolean; art: ReactNode; title: string; sub?: ReactNode; onPlay?: () => void; onMenu?: (at: { x: number; y: number }) => void }) {
  const { navigate } = useRouter();
  const hold = useHold((at) => onMenu?.(at));
  return (
    <div className={`mu-card au-card${round ? " mu-card--artist" : ""}`} {...(onMenu ? hold : {})}>
      <a className="au-card__hit" href={to} draggable={false} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navigate(to); }}>
        {art}
        <span className="mu-card__title">{title}</span>
        {sub && <span className="mu-sub au-card__sub">{sub}</span>}
      </a>
      {onPlay && <button type="button" className="au-card__play" aria-label={`Play ${title}`} onClick={onPlay}><Icon name="play" size={16} className="is-fill" /></button>}
    </div>
  );
}
export const albumTo = (id: string) => `/album/${encodeURIComponent(id)}`;
export const artistTo = (id: string) => `/artist/${encodeURIComponent(id)}`;
export const playlistTo = (id: string) => `/playlist/${encodeURIComponent(id)}`;

export const AlbumCard = ({ a, sub }: { a: Album; sub?: ReactNode }) => (
  <Card
    to={albumTo(a.id)} art={<Cover id={a.coverArt} icon="disc" />} title={a.name} sub={sub ?? [a.artist, a.year].filter(Boolean).join(" · ")}
    onPlay={() => void playLater(getAlbum(a.id).then((x) => x.song!), { source: { label: a.name, to: albumTo(a.id) } })}
    onMenu={(at) => openMenu({ kind: "album", album: a, at })}
  />
);
export const ArtistCard = ({ a, sub }: { a: Artist; sub?: ReactNode }) => (
  <Card to={artistTo(a.id)} round art={<Cover id={a.coverArt ?? `ar-${a.id}`} round icon="user" />} title={a.name} sub={sub ?? (a.albumCount ? plural(a.albumCount, "album") : "Artist")} />
);
export const PlaylistCard = ({ p }: { p: Playlist }) => (
  <Card
    to={playlistTo(p.id)} art={<Cover id={p.coverArt} icon="list" />} title={p.name} sub={plural(p.songCount, "song")}
    onPlay={() => void playLater(getPlaylist(p.id).then((x) => x.entry!), { source: { label: p.name, to: playlistTo(p.id) } })}
    onMenu={(at) => openMenu({ kind: "playlist", playlist: p, at })}
  />
);
export const MixCard = ({ m }: { m: { id: string; name: string; about: string; songs: Song[]; icon: IconName } }) => (
  <Card to={`/mix/${m.id}`} art={<span className="au-mixart"><Mosaic songs={m.songs} icon={m.icon} /><span className="au-mixart__tag"><Icon name={m.icon} size={13} /></span></span>} title={m.name} sub={m.about} onPlay={() => playSongs(m.songs, { source: { label: m.name, to: `/mix/${m.id}` } })} />
);
const Skel = ({ round }: { round?: boolean }) => (
  <div className="mu-card is-skeleton" aria-hidden><span className={`mu-skel mu-skel--cover${round ? " is-round" : ""}`} /><span className="mu-skel mu-skel--line" /><span className="mu-skel mu-skel--line mu-skel--short" /></div>
);
export const Skeletons = ({ n = 12, round }: { n?: number; round?: boolean }) => <>{Array.from({ length: n }, (_, i) => <Skel key={i} round={round} />)}</>;

/** A titled shelf: slides sideways on phones, one line of a grid elsewhere. */
export function Shelf<T>({ title, items, render, loading, round, to, onAction, action }: { title: string; items: T[] | undefined; render: (t: T) => ReactNode; loading?: boolean; round?: boolean; to?: string; action?: string; onAction?: () => void }) {
  const { navigate } = useRouter();
  const phone = usePhone();
  const grid = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(6);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el || phone) return;
    const measure = () => setCols(getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length || 6);
    const ro = new ResizeObserver(measure);
    ro.observe(el); measure();
    return () => ro.disconnect();
  }, [phone, !!items]);
  if (!loading && !items?.length) return null;
  const more = !phone && (items?.length ?? 0) > cols;
  return (
    <section className="mu-row">
      <header className="mu-row__head">
        <h2 className="cx-label">{title}</h2>
        {action ? <Button size="sm" variant="ghost" iconRight="shuffle" onClick={onAction}>{action}</Button>
          : to ? <Button size="sm" variant="ghost" iconRight="arrow-up-right" onClick={() => navigate(to)}>See all</Button>
          : more ? <Button size="sm" variant="ghost" iconRight={open ? "arrow-up" : "chevron-down"} onClick={() => setOpen(!open)}>{open ? "Show less" : `See all ${items!.length}`}</Button> : null}
      </header>
      <div ref={grid} className={`mu-grid au-shelf${round ? " mu-grid--round" : ""}`}>
        {items ? items.slice(0, phone || open ? undefined : cols).map(render) : <Skeletons n={phone ? 4 : cols} round={round} />}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- tracks */

export function Heart({ song, size = 18, className = "" }: { song: Song; size?: number; className?: string }) {
  const on = useLiked("song", song);
  return (
    <button type="button" className={`au-icon au-heart${on ? " is-on" : ""} ${className}`} aria-pressed={on} aria-label={on ? "Remove from Liked songs" : "Add to Liked songs"} onClick={(e) => { e.stopPropagation(); void setLiked("song", song.id, !on); }}>
      <Icon name="heart" size={size} className={on ? "is-fill" : undefined} />
    </button>
  );
}
export const Bars = () => <span className="au-bars" aria-hidden><i /><i /><i /></span>;

/** Swipe a row right to add it to the queue. */
function useSwipeQueue(song: Song) {
  const s = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const el = useRef<HTMLLIElement>(null);
  const move = (dx: number, anim: boolean) => {
    const li = el.current;
    if (!li) return;
    li.style.setProperty("--swipe", `${dx}px`);
    li.toggleAttribute("data-swiping", dx > 0 && !anim);
    li.toggleAttribute("data-armed", dx > 72);
  };
  useEffect(() => {
    const li = el.current;
    if (!li) return;
    const start = (e: TouchEvent) => { const t = e.touches[0]; s.current = t.clientX > 24 && e.touches.length === 1 ? { x: t.clientX, y: t.clientY, on: false } : null; };
    const mv = (e: TouchEvent) => {
      const c = s.current; if (!c) return;
      const t = e.touches[0], dx = t.clientX - c.x, dy = t.clientY - c.y;
      if (!c.on) { if (Math.abs(dy) > 8 || dx < -8) return void (s.current = null); if (dx < 12) return; c.on = true; }
      e.preventDefault();
      move(Math.min(120, dx * 0.8), false);
    };
    const end = () => { const c = s.current; s.current = null; if (c?.on) { const armed = li.hasAttribute("data-armed"); move(0, true); if (armed) { navigator.vibrate?.(8); addToQueue([song]); } } };
    li.addEventListener("touchstart", start, { passive: true });
    li.addEventListener("touchmove", mv, { passive: false });
    li.addEventListener("touchend", end); li.addEventListener("touchcancel", end);
    return () => { li.removeEventListener("touchstart", start); li.removeEventListener("touchmove", mv); li.removeEventListener("touchend", end); li.removeEventListener("touchcancel", end); };
  }, [song]);
  return el;
}

interface RowProps { song: Song; n?: number; onPlay: () => void; album?: boolean; artist?: boolean; grip?: ReactNode; onRemove?: () => void; removeLabel?: string; plays?: boolean; current?: boolean; ri?: number }
export function TrackRow({ song: s, n, onPlay, album = true, artist = true, grip, onRemove, removeLabel, plays, current, ri }: RowProps) {
  const { navigate } = useRouter();
  const now = useCurrent();
  const playing = usePlayer((p) => p.playing);
  const saved = useDownloads().items[s.id];
  const on = current ?? now?.id === s.id;
  const li = useSwipeQueue(s);
  const menu = (at: { x: number; y: number } | HTMLElement) => openMenu({ kind: "songs", songs: [s], at, onRemove, removeLabel });
  const hold = useHold(menu);
  const press = () => (on ? toggle() : onPlay());
  const link = (label: string | undefined, to: string | null) => !label ? null : to ? <a className="mu-link" href={to} onClick={(e) => { e.preventDefault(); if (!matchMedia("(hover: hover)").matches) return; e.stopPropagation(); navigate(to); }}>{label}</a> : label;
  return (
    <li ref={li} data-ri={ri} className={`mu-track au-track${on ? " is-current" : ""}${grip ? " has-grip" : ""}`} {...hold} onClick={(e) => { if (!(e.target as Element).closest("button") && !matchMedia("(hover: hover)").matches) press(); }} onDoubleClick={(e) => { if (!(e.target as Element).closest("button, a") && matchMedia("(hover: hover)").matches) onPlay(); }}>
      <span className="au-track__swipe" aria-hidden><Icon name="queue" size={18} /></span>
      <span className="mu-track__lead">
        {n !== undefined ? <span className="mu-track__n">{on && playing ? <Bars /> : n}</span> : <><Cover id={s.coverArt} size={96} />{on && playing && <span className="au-track__on"><Bars /></span>}</>}
        <button type="button" className={`mu-play mu-track__play${on && playing ? " is-on" : ""}`} aria-label={on && playing ? `Pause ${s.title}` : `Play ${s.title}`} onClick={press}><Icon name={on && playing ? "pause" : "play"} size={12} className="is-fill" /></button>
      </span>
      <span className="mu-track__main">
        <span className="mu-track__title"><span className="au-clip">{s.title}</span>{s.explicitStatus === "explicit" && <span className="mu-e" title="Explicit">E</span>}</span>
        {(artist || album || saved || plays) && (
          <span className="mu-sub">
            {saved && <span className="au-saved" title="Downloaded"><Icon name="download" size={11} /></span>}
            {artist && link(s.artist, s.artistId ? artistTo(s.artistId) : null)}{artist && album && s.album ? " · " : ""}{album && link(s.album, s.albumId ? albumTo(s.albumId) : null)}
            {plays && s.playCount ? `${artist || album ? " · " : ""}${plural(s.playCount, "play")}` : ""}
          </span>
        )}
      </span>
      <Heart song={s} size={16} className="au-track__heart" />
      <span className="mu-track__time">{clock(s.duration)}</span>
      <button type="button" className="au-icon au-track__more" aria-label={`More for ${s.title}`} onClick={(e) => { e.stopPropagation(); menu(e.currentTarget); }}><Icon name="more" size={18} /></button>
      {grip}
    </li>
  );
}

export function TrackList({ songs, source, numbered, album, artist, plays, limit }: { songs: Song[]; source: Source; numbered?: boolean; album?: boolean; artist?: boolean; plays?: boolean; limit?: number }) {
  const { shown, sentinel } = useProgressive(songs, 80);
  const list = limit ? songs.slice(0, limit) : shown;
  const discs = numbered && new Set(songs.map((s) => s.discNumber ?? 1)).size > 1;
  return (
    <>
      <ol className={`mu-tracks${numbered ? " is-numbered" : ""}`}>
        {list.flatMap((s, i) => [
          discs && (i === 0 || s.discNumber !== list[i - 1].discNumber) ? <li key={`d${s.discNumber}`} className="mu-track__disc cx-label">Disc {s.discNumber}</li> : null,
          <TrackRow key={`${s.id}-${i}`} song={s} n={numbered ? s.track || i + 1 : undefined} album={album} artist={artist} plays={plays} onPlay={() => playSongs(songs, { start: i, source })} />,
        ])}
      </ol>
      {!limit && sentinel}
    </>
  );
}

/** Draws long lists a screenful at a time. */
export function useProgressive<T>(xs: T[], step: number) {
  const [n, setN] = useState(step);
  const ref = useSentinel(() => setN((v) => v + step), n < xs.length);
  return { shown: xs.length > n ? xs.slice(0, n) : xs, sentinel: n < xs.length ? <div ref={ref} className="au-sentinel" /> : null };
}
export function useSentinel(run: () => void, on: boolean) {
  const f = useRef(run); f.current = run;
  const io = useRef<IntersectionObserver | null>(null);
  return useCallback((el: HTMLElement | null) => {
    io.current?.disconnect();
    if (!el || !on) return;
    io.current = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (f.current(), io.current?.unobserve(el), requestAnimationFrame(() => el.isConnected && io.current?.observe(el))), { rootMargin: "900px" });
    io.current.observe(el);
  }, [on]);
}

export function PlayPair({ songs, source, extra }: { songs: Song[]; source: Source; extra?: ReactNode }) {
  const mine = usePlayer((p) => p.source?.to === source.to && p.playing && !p.station);
  return (
    <div className="mu-artist__actions au-actions">
      <Button variant="primary" icon={mine ? "pause" : "play"} disabled={!songs.length} onClick={() => (mine ? toggle() : playSongs(songs, { source, shuffle: false }))}>{mine ? "Pause" : "Play"}</Button>
      <Button icon="shuffle" disabled={!songs.length} onClick={() => playSongs(songs, { source, shuffle: true })}>Shuffle</Button>
      {extra}
    </div>
  );
}

export function Blank({ icon = "music", title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return <div className="mu-blank"><Icon name={icon} size={20} /><strong>{title}</strong>{typeof children === "string" ? <p>{children}</p> : children}</div>;
}
export const Failed = ({ error, retry }: { error: unknown; retry: () => void }) => (
  <Blank icon="info" title="Couldn't load this"><p>{error instanceof Error ? error.message : ""}</p><Button size="sm" icon="refresh" onClick={retry}>Try again</Button></Blank>
);

/* --------------------------------------------------------------- slider */

export function Slider({ value, max, onChange, onCommit, label, text, buffered }: { value: number; max: number; onChange?: (v: number) => void; onCommit?: (v: number) => void; label: string; text?: string; buffered?: number }) {
  const [drag, setDrag] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const v = drag ?? value;
  const at = (e: RPE) => { const r = box.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * max; };
  const pct = (x: number) => (max > 0 ? Math.min(100, (x / max) * 100) : 0);
  const key = (e: KeyboardEvent) => {
    const step = max > 10 ? 5 : max / 20;
    const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? step : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const n = Math.max(0, Math.min(max, value + d));
    onChange?.(n); onCommit?.(n);
  };
  return (
    <div
      ref={box} className={`au-slider${drag !== null ? " is-drag" : ""}`} role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(max * 100) / 100} aria-valuenow={Math.round(v * 100) / 100} aria-valuetext={text} data-own-swipe
      onKeyDown={key}
      onPointerDown={(e) => { if (e.button || max <= 0) return; e.currentTarget.setPointerCapture(e.pointerId); const x = at(e); setDrag(x); onChange?.(x); }}
      onPointerMove={(e) => { if (drag === null) return; const x = at(e); setDrag(x); onChange?.(x); }}
      onPointerUp={(e) => { if (drag === null) return; onCommit?.(at(e)); setDrag(null); }}
      onPointerCancel={() => setDrag(null)}
    >
      <span className="au-slider__track">{buffered !== undefined && <span className="au-slider__buf" style={{ width: `${pct(buffered)}%` }} />}<span className="au-slider__fill" style={{ width: `${pct(v)}%` }} /></span>
      <span className="au-slider__thumb" style={{ left: `${pct(v)}%` }} />
    </div>
  );
}

/* -------------------------------------------------------------- reorder */

/** Drag rows (marked `data-ri`) by a grip, with a mouse or a finger; scrolls near the edges. */
export function useReorder(onMove: (from: number, to: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const done = useRef(onMove); done.current = onMove;
  const grip = (i: number) => (
    <button
      type="button" className="au-icon au-grip" aria-label="Reorder (arrow keys move it)" data-own-swipe
      onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); done.current(i, i + (e.key === "ArrowUp" ? -1 : 1)); } }}
      onTouchStart={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        const ol = list.current;
        if (!ol || e.button) return;
        e.preventDefault();
        const btn = e.currentTarget;
        btn.setPointerCapture(e.pointerId);
        const rows = [...ol.querySelectorAll<HTMLElement>("[data-ri]")];
        const at = rows.findIndex((r) => r.dataset.ri === String(i));
        const me = rows[at];
        if (!me) return;
        let sc: HTMLElement | null = ol;
        while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
        const top0 = sc?.scrollTop ?? 0;
        const mids = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; });
        const h = me.offsetHeight;
        let y = e.clientY, to = at;
        const y0 = y;
        me.setAttribute("data-drag", "");
        const place = () => {
          const d = y - y0 + (sc?.scrollTop ?? 0) - top0;
          const mid = mids[at] + d;
          to = at;
          for (let k = 0; k < mids.length; k++) { if (k < at && mid < mids[k]) { to = k; break; } if (k > at && mid > mids[k]) to = k; }
          rows.forEach((r, k) => { r.style.transform = k === at ? `translateY(${d}px)` : k > at && k <= to ? `translateY(${-h}px)` : k < at && k >= to ? `translateY(${h}px)` : ""; });
        };
        const timer = setInterval(() => {
          if (!sc) return;
          const b = sc.getBoundingClientRect();
          const v = y < b.top + 60 ? -10 : y > b.bottom - 60 ? 10 : 0;
          if (v) { sc.scrollTop += v; place(); }
        }, 16);
        const move = (ev: PointerEvent) => { y = ev.clientY; place(); };
        const end = (ev: PointerEvent) => {
          clearInterval(timer);
          btn.removeEventListener("pointermove", move); btn.removeEventListener("pointerup", end); btn.removeEventListener("pointercancel", end);
          rows.forEach((r) => { r.style.transition = "none"; r.style.transform = ""; requestAnimationFrame(() => (r.style.transition = "")); });
          me.removeAttribute("data-drag");
          if (ev.type === "pointerup" && to !== at) done.current(Number(rows[at].dataset.ri), Number(rows[to].dataset.ri));
        };
        btn.addEventListener("pointermove", move); btn.addEventListener("pointerup", end); btn.addEventListener("pointercancel", end);
      }}
    ><Icon name="grip" size={18} /></button>
  );
  return { list, grip };
}
export const moved = <T,>(xs: T[], from: number, to: number) => { const a = [...xs]; const [x] = a.splice(from, 1); a.splice(Math.max(0, to), 0, x); return a; };
