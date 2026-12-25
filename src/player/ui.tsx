import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button, Icon, Menu, MenuItem, Segmented, useFocusTrap, useLayer, usePhone, usePopover } from "@cortex/ui";
import { coverUrl, type Song } from "../lib/api";
import { useLyrics } from "../lib/data";
import { clock } from "../lib/format";
import { useRouter } from "../lib/router";
import { Blank, Cover, Heart, Slider, TrackRow, artistTo, albumTo, moved, useReorder } from "../ui";
import { openAdd, openMenu } from "../menu";
import { clearUpcoming, cycleRepeat, jumpTo, next, player, prev, removeFromQueue, reorderUpcoming, seek, setRate, setShuffle, setSleep, setVolume, toggle, toggleMute, useClock, useCurrent, usePlayer, volumeWorks } from "./engine";
import { closePlayer, openPlayer, setPanel, toggleSide, useOpen, type Panel } from "./open";

const PlayIcon = ({ size }: { size: number }) => {
  const playing = usePlayer((s) => s.playing), loading = usePlayer((s) => s.loading);
  return loading ? <span className="au-spin" style={{ width: size, height: size }} /> : <Icon name={playing ? "pause" : "play"} size={size} className="is-fill" />;
};
const PlayBtn = ({ size, className }: { size: number; className: string }) => {
  const on = usePlayer((s) => s.playing || s.loading);
  return <button type="button" className={className} aria-label={on ? "Pause" : "Play"} onClick={(e) => { e.stopPropagation(); toggle(); }}><PlayIcon size={size} /></button>;
};

function Transport({ big }: { big?: boolean }) {
  const shuffle = usePlayer((s) => s.shuffle), repeat = usePlayer((s) => s.repeat), radio = usePlayer((s) => !!s.station);
  const z = big ? 24 : 18;
  return (
    <div className={`au-transport${big ? " is-big" : ""}`}>
      <button type="button" className={`au-icon${shuffle ? " is-on" : ""}`} aria-label="Shuffle" aria-pressed={shuffle} disabled={radio} onClick={() => setShuffle(!shuffle)}><Icon name="shuffle" size={z} /></button>
      <button type="button" className="au-icon au-skip" aria-label="Previous" disabled={radio} onClick={prev}><Icon name="prev" size={big ? 30 : 18} className="is-fill" /></button>
      <PlayBtn size={big ? 28 : 16} className="au-play" />
      <button type="button" className="au-icon au-skip" aria-label="Next" disabled={radio} onClick={() => next()}><Icon name="next" size={big ? 30 : 18} className="is-fill" /></button>
      <button type="button" className={`au-icon${repeat !== "off" ? " is-on" : ""}`} aria-label={`Repeat: ${repeat}`} disabled={radio} onClick={cycleRepeat}><Icon name="repeat" size={z} />{repeat === "one" && <span className="au-one">1</span>}</button>
    </div>
  );
}

function Scrub({ inline }: { inline?: boolean }) {
  const { pos, dur, buffered } = useClock();
  const radio = usePlayer((s) => !!s.station);
  const [drag, setDrag] = useState<number | null>(null);
  const t = drag ?? Math.min(pos, dur || pos);
  if (radio) return <div className="au-scrub is-radio"><span className="cx-label">Live</span></div>;
  return (
    <div className={`au-scrub${inline ? " is-inline" : ""}`}>
      <span>{clock(t)}</span>
      <Slider label="Position" value={t} max={dur} buffered={buffered} text={`${clock(t)} of ${clock(dur)}`} onChange={setDrag} onCommit={(v) => { seek(v); setDrag(null); }} />
      <span>{inline ? clock(dur) : `-${clock(dur - t)}`}</span>
    </div>
  );
}

/* --------------------------------------------------------- bottom bars */

/** Follows a finger sideways to change track, or vertically to open or close. */
function useFling(o: { x?: boolean; down?: () => void; up?: () => void; follow?: () => HTMLElement | null }) {
  const [el, ref] = useState<HTMLElement | null>(null); // state, not a ref: the artwork leaves and comes back with the queue and lyrics
  const cb = useRef(o); cb.current = o;
  useEffect(() => {
    if (!el) return;
    let s: { x: number; y: number; t: number; axis: "" | "x" | "y" } | null = null;
    const art = () => el.querySelector<HTMLElement>("[data-slide]") ?? el;
    const set = (n: HTMLElement | null | undefined, tr: string, anim: boolean) => { if (!n) return; n.style.transition = anim ? "transform 240ms var(--ease-out), opacity 240ms" : "none"; n.style.transform = tr; };
    const start = (e: TouchEvent) => { const t = e.touches[0]; s = e.touches.length === 1 && !(e.target as Element).closest("[role=slider], .au-grip") ? { x: t.clientX, y: t.clientY, t: e.timeStamp, axis: "" } : null; };
    const move = (e: TouchEvent) => {
      if (!s) return;
      const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (!s.axis) {
        if (Math.hypot(dx, dy) < 9) return;
        s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if ((s.axis === "x" && !cb.current.x) || (s.axis === "y" && !(dy > 0 ? cb.current.down : cb.current.up))) return void (s = null);
      }
      e.preventDefault();
      if (s.axis === "x") set(art(), `translateX(${dx}px)`, false);
      else set(cb.current.follow?.(), `translateY(${Math.max(0, dy)}px)`, false);
    };
    const end = (e: TouchEvent) => {
      const c = s; s = null;
      if (!c?.axis) return;
      const t = e.changedTouches[0], dx = t.clientX - c.x, dy = t.clientY - c.y, ms = Math.max(1, e.timeStamp - c.t);
      if (c.axis === "x") {
        const a = art(), go = e.type === "touchend" && (Math.abs(dx) > el.clientWidth * 0.28 || (Math.abs(dx) > 40 && Math.abs(dx) / ms > 0.45));
        if (!go) return set(a, "", true);
        const out = dx < 0 ? -1 : 1;
        set(a, `translateX(${out * 110}%)`, true);
        const i = player().index;
        setTimeout(() => {
          if (out < 0) next(); else if (i > 0) jumpTo(player().queue[i - 1].uid); else seek(0);
          set(a, `translateX(${-out * 60}%)`, false); void a.offsetWidth; set(a, "", true);
        }, 170);
      } else {
        const box = cb.current.follow?.();
        const far = Math.abs(dy) > 110 || (Math.abs(dy) > 35 && Math.abs(dy) / ms > 0.5);
        if (e.type === "touchend" && far) { if (dy > 0) { set(box, "translateY(100%)", true); setTimeout(() => { cb.current.down?.(); }, box ? 190 : 0); } else cb.current.up?.(); }
        else set(box, "", true);
      }
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    return () => { el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end); };
  }, [el]);
  return ref;
}

const Progress = () => { const { pos, dur } = useClock(); return <span className="au-mini__bar" aria-hidden><span style={{ transform: `scaleX(${dur ? Math.min(1, pos / dur) : 0})` }} /></span>; };

export function MiniPlayer() {
  const song = useCurrent();
  const station = usePlayer((s) => s.station);
  const ref = useFling({ x: !station, up: () => openPlayer() });
  if (!song && !station) return null;
  return (
    <div ref={ref} className="au-mini cx-floating" data-own-swipe>
      <button type="button" className="au-mini__open" aria-label="Open the player" onClick={() => openPlayer()}>
        <span className="au-mini__slide" data-slide>
          <span className="au-mini__art">{station ? <Cover icon="radio" /> : <Cover id={song!.coverArt} size={96} />}</span>
          <span className="au-mini__text"><strong>{station?.name ?? song!.title}</strong><span>{station ? "Radio" : song!.artist}</span></span>
        </span>
      </button>
      {song && !station && <Heart song={song} size={20} />}
      <PlayBtn size={22} className="au-icon au-mini__play" />
      <Progress />
    </div>
  );
}

export function PlayerBar() {
  const song = useCurrent();
  const station = usePlayer((s) => s.station);
  const { navigate } = useRouter();
  const { side } = useOpen();
  if (!song && !station) return null;
  return (
    <footer className="au-bar" aria-label="Player">
      <div className="au-bar__now">
        <button type="button" className="au-bar__art" aria-label="Open full screen" onClick={() => openPlayer()}>{station ? <Cover icon="radio" /> : <Cover id={song!.coverArt} size={128} />}</button>
        <span className="au-bar__text">
          <strong>{station ? station.name : <button type="button" className="mu-link" onClick={() => song!.albumId && navigate(albumTo(song!.albumId))}><span className="au-clip">{song!.title}</span></button>}</strong>
          <span className="mu-sub">{station ? "Radio" : song!.artistId ? <button type="button" className="mu-link" onClick={() => navigate(artistTo(song!.artistId!))}><span className="au-clip">{song!.artist}</span></button> : song!.artist}</span>
        </span>
        {song && !station && <Heart song={song} />}
      </div>
      <div className="au-bar__mid"><Transport /><Scrub inline /></div>
      <div className="au-bar__end">
        <Sleep />
        <button type="button" className={`au-icon${side === "lyrics" ? " is-on" : ""}`} aria-label="Lyrics" title="Lyrics" aria-pressed={side === "lyrics"} onClick={() => toggleSide("lyrics")}><Icon name="mic" size={18} /></button>
        <button type="button" className={`au-icon${side === "queue" ? " is-on" : ""}`} aria-label="Queue" title="Queue" aria-pressed={side === "queue"} onClick={() => toggleSide("queue")}><Icon name="queue" size={18} /></button>
        <Volume />
        <button type="button" className="au-icon" aria-label="Full screen" title="Full screen" onClick={() => openPlayer("lyrics")}><Icon name="fit" size={18} /></button>
      </div>
    </footer>
  );
}
function Volume() {
  const v = usePlayer((s) => (s.muted ? 0 : s.volume));
  if (!volumeWorks) return null;
  return <span className="au-vol"><button type="button" className="au-icon" aria-label={v ? "Mute" : "Unmute"} onClick={toggleMute}><Icon name={v ? "volume" : "mute"} size={18} /></button><Slider label="Volume" value={v} max={1} text={`${Math.round(v * 100)}%`} onChange={setVolume} /></span>;
}

function Sleep({ label }: { label?: boolean }) {
  const pop = usePopover();
  const sleep = usePlayer((s) => s.sleep);
  const [, tick] = useState(0);
  useEffect(() => { if (!sleep?.at) return; const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, [sleep]);
  const left = sleep?.at ? `${Math.max(1, Math.ceil((sleep.at - Date.now()) / 60000))}m` : sleep ? "End" : null;
  const pick = (v: number | "track" | null) => { pop.close(); setSleep(v); };
  return (
    <>
      <button ref={pop.ref} type="button" className={`au-icon${sleep ? " is-on" : ""}`} aria-label={sleep ? `Sleep timer: ${left}` : "Sleep timer"} title="Sleep timer" onClick={pop.toggle}><Icon name="moon" size={label ? 22 : 18} />{left && <span className="au-one is-wide">{left}</span>}</button>
      <Menu open={pop.open} onClose={pop.close} anchor={pop.ref} placement="top-end" aria-label="Sleep timer">
        {[5, 15, 30, 45, 60].map((m) => <MenuItem key={m} onClick={() => pick(m)}>{m === 60 ? "1 hour" : `${m} minutes`}</MenuItem>)}
        <MenuItem onClick={() => pick("track")}>End of this song</MenuItem>
        {sleep && <MenuItem danger onClick={() => pick(null)}>Turn off timer</MenuItem>}
      </Menu>
    </>
  );
}
function Speed() {
  const pop = usePopover();
  const rate = usePlayer((s) => s.rate);
  return (
    <>
      <button ref={pop.ref} type="button" className={`au-icon au-rate${rate !== 1 ? " is-on" : ""}`} aria-label={`Speed: ${rate}×`} onClick={pop.toggle}>{rate}×</button>
      <Menu open={pop.open} onClose={pop.close} anchor={pop.ref} placement="top-start" aria-label="Playback speed">
        {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => <MenuItem key={r} checked={r === rate} onClick={() => { pop.close(); setRate(r); }}>{r === 1 ? "Normal" : `${r}×`}</MenuItem>)}
      </Menu>
    </>
  );
}

/* --------------------------------------------------- queue and lyrics */

export function Queue() {
  const { queue, index, source } = usePlayer((s) => s);
  const up = queue.slice(index + 1);
  const hand = up.filter((q) => q.queued).length;
  const [n, setN] = useState(60);
  const { list, grip } = useReorder((a, b) => { if (b >= 0 && b < up.length) reorderUpcoming(moved(up, a, b).map((q) => q.uid)); });
  const now = queue[index];
  if (!now) return <Blank icon="queue" title="The queue is empty">Play something, and what's next shows here.</Blank>;
  return (
    <div className="au-queue">
      <h3 className="cx-label">Now playing</h3>
      <ol className="mu-tracks"><TrackRow song={now.song} onPlay={() => {}} album={false} current /></ol>
      <header className="au-queue__head">
        <h3 className="cx-label">{hand ? "Next in queue" : source ? `Next from ${source.label}` : "Up next"}</h3>
        <span>
          <Button size="sm" variant="ghost" icon="plus" aria-label="Save as playlist" title="Save as playlist" onClick={() => openAdd(queue.map((q) => q.song), source?.label ?? "Queue")} />
          {up.length > 0 && <Button size="sm" variant="ghost" onClick={() => clearUpcoming(hand > 0)}>Clear</Button>}
        </span>
      </header>
      {!up.length && <p className="mu-sub">Nothing after this.</p>}
      <ol className="mu-tracks" ref={list}>
        {up.slice(0, n).flatMap((q, i) => [
          hand > 0 && i === hand ? <li key="from" className="mu-track__disc cx-label">{source ? `Next from ${source.label}` : "After that"}</li> : null,
          <TrackRow key={q.uid} ri={i} song={q.song} album={false} current={false} onPlay={() => jumpTo(q.uid)} grip={grip(i)} onRemove={() => removeFromQueue(q.uid)} removeLabel="Remove from queue" />,
        ])}
      </ol>
      {up.length > n && <Button size="sm" variant="ghost" onClick={() => setN(n + 100)}>Show more</Button>}
    </div>
  );
}

export function LyricsView({ song }: { song: Song | null }) {
  const q = useLyrics(song);
  const { pos } = useClock();
  const box = useRef<HTMLDivElement>(null);
  const free = useRef(0); // while you scroll by hand, following waits
  const l = q.data;
  const t = pos * 1000 + 250 + (l?.offset ?? 0);
  let at = -1;
  if (l?.synced) for (let i = 0; i < l.line.length && (l.line[i].start ?? 0) <= t; i++) at = i;
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-l="${Math.max(0, at)}"]`);
    const sc = box.current;
    if (!el || !sc || !l?.synced || Date.now() < free.current) return;
    sc.scrollTo({ top: el.offsetTop - sc.clientHeight * 0.36, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [at, l]);
  const hold = () => { free.current = Date.now() + 3500; };
  if (q.isPending && song) return <div className="au-lyrics"><p className="mu-sub">Looking for lyrics…</p></div>;
  if (!l) return <Blank icon="mic" title="No lyrics for this song">Navidrome reads them from the file's tags or an .lrc file beside it.</Blank>;
  return (
    <div className={`au-lyrics${l.synced ? " is-synced" : ""}`} ref={box} onTouchMove={hold} onWheel={hold}>
      {l.line.map((x, i) => l.synced
        ? <button type="button" key={i} data-l={i} className={i === at ? "is-on" : i < at ? "is-past" : ""} onClick={() => { free.current = 0; seek((x.start ?? 0) / 1000); }}>{x.value || "♪"}</button>
        : <p key={i}>{x.value || " "}</p>)}
    </div>
  );
}

export function SidePanel() {
  const { side } = useOpen();
  const song = useCurrent();
  if (!side) return null;
  return (
    <aside className="au-side" aria-label={side === "queue" ? "Queue" : "Lyrics"}>
      <header><Segmented size="sm" value={side} onChange={(v) => v !== side && toggleSide(v as Panel)} options={[{ value: "queue", label: "Queue" }, { value: "lyrics", label: "Lyrics" }]} /><Button size="sm" variant="ghost" icon="x" aria-label="Close" onClick={() => toggleSide(side)} /></header>
      {side === "queue" ? <div className="au-side__body"><Queue /></div> : <LyricsView song={song} />}
    </aside>
  );
}

/* ---------------------------------------------------------- full screen */

export function NowPlaying() {
  const { full } = useOpen();
  return full ? <Full /> : null;
}
function Full() {
  const { panel } = useOpen();
  const song = useCurrent();
  const station = usePlayer((s) => s.station);
  const source = usePlayer((s) => s.source);
  const playing = usePlayer((s) => s.playing);
  const phone = usePhone();
  const { navigate } = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const top = useLayer(true);
  useFocusTrap(true, box);
  const [out, setOut] = useState(false);
  const close = () => { setOut(true); setTimeout(closePlayer, 200); };
  const follow = () => box.current;
  const head = useFling({ down: closePlayer, follow });
  const art = useFling({ x: !station, down: closePlayer, follow });
  useEffect(() => { if (!song && !station) closePlayer(); }, [song, station]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && top()) close(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  if (!song && !station) return null;
  const go = (to: string) => { closePlayer(); navigate(to); };
  const view: ReactNode = panel === "queue" ? <div className="au-full__scroll"><Queue /></div> : panel === "lyrics" ? <LyricsView song={song} /> : null;
  const artwork = (
    <div className="au-full__art" ref={art}>
      <div className={`au-full__cover${playing ? "" : " is-paused"}`} data-slide>{station ? <Cover icon="radio" /> : <Cover id={song!.coverArt} size={800} icon="disc" />}</div>
    </div>
  );
  return (
    <div ref={box} className={`au-full${panel ? " has-panel" : ""}${out ? " is-out" : ""}`} role="dialog" aria-modal="true" aria-label="Now playing" tabIndex={-1} data-own-swipe data-layer-open>
      {song?.coverArt && !station && <img key={song.coverArt} className="au-full__wash" src={coverUrl(song.coverArt, 96)!} alt="" aria-hidden />}
      <header className="au-full__head" ref={head}>
        <button type="button" className="au-icon" aria-label="Close the player" onClick={close}><Icon name="chevron-down" size={24} /></button>
        <button type="button" className="au-full__from" disabled={!source?.to || !!station} onClick={() => source?.to && go(source.to)}><span className="cx-label">Playing from</span><span className="au-clip">{station ? "Radio" : source?.label ?? "Your library"}</span></button>
        {song && !station ? <button type="button" className="au-icon" aria-label="More" onClick={(e) => openMenu({ kind: "songs", songs: [song], at: e.currentTarget })}><Icon name="more" size={24} /></button> : <span className="au-icon" />}
      </header>
      <div className="au-full__stage">
        {(!phone || !panel) && artwork}
        {view && <div className="au-full__panel">{view}</div>}
      </div>
      <div className="au-full__foot">
        <div className="au-full__title">
          {phone && panel && song && <span className="au-full__thumb"><Cover id={song.coverArt} size={128} /></span>}
          <span>
            <h1><span className="au-clip">{station?.name ?? song!.title}</span></h1>
            {station ? <span className="mu-sub">Live radio</span> : <button type="button" className="mu-link" disabled={!song!.artistId} onClick={() => go(artistTo(song!.artistId!))}><span className="au-clip">{song!.artist}</span></button>}
          </span>
          {song && !station && <><button type="button" className="au-icon" aria-label="Add to playlist" onClick={() => openAdd([song])}><Icon name="plus" size={24} /></button><Heart song={song} size={24} /></>}
        </div>
        <Scrub />
        <Transport big />
        <div className="au-full__tools">
          <Speed /><Sleep label />
          <button type="button" className={`au-icon${panel === "lyrics" ? " is-on" : ""}`} aria-pressed={panel === "lyrics"} aria-label="Lyrics" onClick={() => setPanel(panel === "lyrics" ? null : "lyrics")}><Icon name="mic" size={22} /></button>
          <button type="button" className={`au-icon${panel === "queue" ? " is-on" : ""}`} aria-pressed={panel === "queue"} aria-label="Queue" onClick={() => setPanel(panel === "queue" ? null : "queue")}><Icon name="queue" size={22} /></button>
        </div>
      </div>
    </div>
  );
}
