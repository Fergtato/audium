import { useState, type ReactNode } from "react";
import { Button, Icon, OverflowMenu } from "@cortex/ui";
import { findTitle, normName, type AlbumSummary, type ArtistSummary, type LidarrAlbum, type Track } from "../../shared/music";
import { api, getSession } from "../lib/api";
import { lidarr, requestAlbum, togglePreview, useAsked, useCanGet, useCatalogueAlbum, useCatalogueAlbums, useCatalogueArtist, useDiscover, useFavourites, useFindArtist, useGet, useGetSearch, useInLidarr, useLidarrArtists, useOwned, usePreview, useRelated, useRequests } from "../lib/get";
import { useDialog } from "../lib/Dialog";
import { bytes, clock, longTime, plural } from "../lib/format";
import { useRouter } from "../lib/router";
import { errText, toast } from "../lib/toast";
import { Blank, Cover, Failed, Frame, Shelf, albumTo, artistTo } from "../ui";
import { AddArtist, ChooseAlbums } from "./request";

/* Music you don't have yet: look it up, listen to 30 seconds, ask Lidarr for it. */

const getArtist = (id: number) => `/get/artist/${id}`, getAlbum = (id: number) => `/get/album/${id}`;
const year = (d: string) => d.slice(0, 4);
const ROOT = { label: "Get music", to: "/get" };
const Credit = () => <p className="mu-credit">Search, charts, pictures and previews from Deezer.</p>;

/** Not connected, or not open to this person. */
function Closed({ crumbs }: { crumbs: Parameters<typeof Frame>[0]["crumbs"] }) {
  const s = useGet(), { navigate } = useRouter();
  return (
    <Frame crumbs={crumbs}>
      {s.isError ? <Failed error={s.error} retry={() => void s.refetch()} /> : s.isPending ? null
        : s.data.connected ? <Blank icon="lock" title="Requests are off for your account">A Navidrome admin can open them to everyone in Settings.</Blank>
        : <Blank icon="download" title="Connect Lidarr to get new music">{s.data.admin ? <Button variant="primary" onClick={() => navigate("/settings")}>Open settings</Button> : "A Navidrome admin can connect it in Settings."}</Blank>}
    </Frame>
  );
}

type Status = { text: string; done?: boolean; busy?: boolean } | null;
const lidarrStatus = (l: LidarrAlbum | undefined): Status => !l || l.state === "unmonitored" ? null : l.state === "downloaded" ? { text: "Downloaded", done: true } : { text: l.state === "partial" ? `${l.downloaded.files} of ${l.downloaded.wanted} songs` : "Requested" };
function useStatus(a: AlbumSummary, l?: LidarrAlbum): Status {
  const asked = useAsked(a.id), can = useCanGet();
  const reqs = useRequests(can).data;
  const known = lidarrStatus(l);
  if (known) return known;
  if (asked) return asked === "busy" ? { text: "Requesting…", busy: true } : { text: "Requested" };
  const who = normName(a.artistName), what = normName(a.title);
  if (reqs?.queue.some((q) => normName(q.artistName) === who && normName(q.albumTitle) === what)) return { text: "Downloading" };
  if (reqs?.wanted.some((w) => normName(w.artistName) === who && normName(w.title) === what)) return { text: "Requested" };
  return null;
}

/** A catalogue album. One you have opens your copy; one you don't can be requested from the card. */
export function GetAlbumCard({ a, l, sub }: { a: AlbumSummary; l?: LidarrAlbum; sub?: string }) {
  const { navigate } = useRouter();
  const mine = useOwned().album(a.artistName, a.title), s = useStatus(a, l);
  const to = mine ? albumTo(mine) : getAlbum(a.id);
  return (
    <div className="mu-card au-card">
      <a className="au-card__hit" href={to} draggable={false} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navigate(to); }}>
        <Cover src={a.cover} icon="disc" />
        <span className="mu-card__title">{a.title}</span>
        <span className="mu-sub au-card__sub">{mine ? "In your library" : s ? s.text : (sub ?? a.artistName)}</span>
      </a>
      {mine || s ? <span className="au-get__state" aria-hidden><Icon name={mine || s?.done ? "check" : "clock"} size={13} /></span>
        : <button type="button" className="au-get__btn" aria-label={`Request ${a.title} by ${a.artistName}`} onClick={() => void requestAlbum(a)}><Icon name="plus" size={16} /></button>}
    </div>
  );
}
export function GetArtistCard({ a }: { a: ArtistSummary }) {
  const { navigate } = useRouter();
  return (
    <div className="mu-card au-card mu-card--artist">
      <a className="au-card__hit" href={getArtist(a.id)} draggable={false} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navigate(getArtist(a.id)); }}>
        <Cover src={a.picture} round icon="user" /><span className="mu-card__title">{a.name}</span><span className="mu-sub au-card__sub">{a.albums ? plural(a.albums, "release") : "Artist"}</span>
      </a>
    </div>
  );
}

/** Songs you don't have: tap to hear 30 seconds. */
function Previews({ tracks, album }: { tracks: Track[]; album?: boolean }) {
  const p = usePreview();
  return (
    <ol className="mu-tracks">
      {tracks.map((t, i) => {
        const on = p.id === t.id;
        return (
          <li key={t.id}>
            <button type="button" className={`au-preview${on ? " is-on" : ""}`} disabled={!t.hasPreview} aria-label={`${on ? "Stop" : "Preview"} ${t.title}`} onClick={() => togglePreview(t.id)}>
              {album ? <span className="mu-track__n">{on ? <Icon name="pause" size={14} className="is-fill" /> : t.position || i + 1}</span> : <span className="au-preview__art"><Cover src={t.cover} />{on && <span className="au-track__on"><Icon name="pause" size={14} className="is-fill" /></span>}</span>}
              <span className="au-pick__text"><strong>{t.title}{t.explicit && <span className="mu-e" title="Explicit">E</span>}</strong><span className="mu-sub">{on ? (p.loading ? "Loading preview…" : "Playing a 30 second preview") : album ? t.artistName : t.albumTitle}</span></span>
              <span className="mu-track__time">{clock(t.duration)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const Section = ({ title, children, end }: { title: string; children: ReactNode; end?: ReactNode }) => <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">{title}</h2>{end}</header>{children}</section>;

/* ---------------------------------------------------------------- pages */

function Like({ name }: { name: string }) {
  const own = useOwned(), id = useFindArtist(name, true).data?.id, r = useRelated(id);
  return <Shelf title={`If you like ${name}`} round items={r.data?.filter((a) => !own.artist(a.name))} render={(a) => <GetArtistCard key={a.id} a={a} />} />;
}
export function GetPage() {
  const can = useCanGet(), d = useDiscover(can), reqs = useRequests(can), favs = useFavourites(3);
  const { navigate } = useRouter();
  if (!can) return <Closed crumbs={["Get music"]} />;
  const n = reqs.data?.queue.length ?? 0;
  return (
    <Frame crumbs={["Get music"]}>
      <nav className="au-quick au-get__top" aria-label="Get music">
        <a href="/search" onClick={(e) => { e.preventDefault(); navigate("/search"); setTimeout(() => window.dispatchEvent(new Event("audium:search")), 60); }}><span className="au-get__ico"><Icon name="search" size={20} /></span><span className="au-quick__label">Search all music</span></a>
        <a href="/requests" onClick={(e) => { e.preventDefault(); navigate("/requests"); }}><span className="au-get__ico"><Icon name="download" size={20} /></span><span className="au-quick__label">Requests{n ? ` · ${n} downloading` : ""}</span></a>
      </nav>
      {favs.map((f) => <Like key={f} name={f} />)}
      {d.isError ? <Failed error={d.error} retry={() => void d.refetch()} /> : <>
        <Shelf title="New releases" items={d.data?.releases} loading={d.isPending} render={(a) => <GetAlbumCard key={a.id} a={a} />} />
        <Shelf title="Popular albums" items={d.data?.albums} loading={d.isPending} render={(a) => <GetAlbumCard key={a.id} a={a} />} />
        <Shelf title="Popular artists" round items={d.data?.artists} loading={d.isPending} render={(a) => <GetArtistCard key={a.id} a={a} />} />
      </>}
      <Credit />
    </Frame>
  );
}

const GROUPS: [AlbumSummary["type"], string][] = [["album", "Albums"], ["ep", "EPs"], ["single", "Singles"], ["compile", "Compilations"]];
export function GetArtistPage({ id }: { id: number }) {
  const can = useCanGet(), q = useCatalogueArtist(can ? id : 0), view = useInLidarr(can ? id : null);
  const own = useOwned(), dialog = useDialog(), { navigate } = useRouter();
  const [adding, setAdding] = useState(false);
  const [choosing, setChoosing] = useState(false);
  if (!can) return <Closed crumbs={[ROOT, "Artist"]} />;
  if (q.isError) return <Frame crumbs={[ROOT, "Artist"]}><Failed error={q.error} retry={() => void q.refetch()} /></Frame>;
  const a = q.data?.artist, entry = view.data?.entry, theirs = view.data?.albums ?? [], mine = a && own.artist(a.name);
  const admin = getSession()?.admin;
  const run = (p: Promise<unknown>, ok: string) => void p.then(() => toast(ok), (e) => toast(errText(e)));
  const d = entry?.downloaded;
  return (
    <Frame crumbs={[ROOT, a?.name ?? "Artist"]}>
      <section className="mu-artist">
        <span className="mu-artist__wash au-washbox" aria-hidden><Cover src={a?.picture} /></span>
        <span className="mu-artist__portrait"><Cover src={a?.pictureXl} round icon="user" /></span>
        <div className="mu-artist__body">
          <span className="cx-label">Artist</span>
          <h1 className="mu-artist__name">{a?.name ?? " "}</h1>
          <span className="mu-sub">{[a?.albums ? plural(a.albums, "release") : null, entry ? (d?.wanted ? `${d.files} of ${plural(d.wanted, "song")} downloaded` : "In Lidarr") : null, d?.size ? bytes(d.size) : null, entry && !entry.monitored ? "Paused" : null].filter(Boolean).join(" · ")}</span>
          <div className="mu-artist__actions">
            {entry ? <Button variant="primary" icon="check-square" disabled={!theirs.length} onClick={() => setChoosing(true)}>{theirs.length ? "Choose albums" : "Reading albums…"}</Button>
              : <Button variant="primary" icon="plus" disabled={!a || view.isPending || view.isError} onClick={() => setAdding(true)}>{view.isPending ? "Checking Lidarr…" : "Add artist"}</Button>}
            {mine && <Button icon="music" onClick={() => navigate(artistTo(mine))}>In your library</Button>}
            {entry && <OverflowMenu label="More" items={[
              { icon: "search", label: "Search for missing songs", onSelect: () => run(lidarr.searchMissing(entry.id), "Lidarr is searching") },
              ...(admin ? [
                { icon: entry.monitored ? "eye-off" as const : "eye" as const, label: entry.monitored ? "Pause downloads" : "Resume downloads", onSelect: () => run(lidarr.monitor(entry.id, !entry.monitored), entry.monitored ? "Paused" : "Resumed") },
                { icon: "trash" as const, label: "Remove from Lidarr", danger: true, onSelect: async () => { if (await dialog.confirm(`Remove ${entry.name} from Lidarr? It stops downloading them. Songs you already have stay.`, { confirmLabel: "Remove", danger: true })) run(lidarr.remove(entry.id), `Removed ${entry.name}`); } },
              ] : []),
            ]} />}
          </div>
          {view.isError && <p className="mu-error">{errText(view.error)}</p>}
        </div>
      </section>
      {!!q.data?.top.length && <Section title="Popular"><Previews tracks={q.data.top.slice(0, 5)} /></Section>}
      {GROUPS.map(([t, label]) => <Shelf key={t} title={label} loading={q.isPending && t === "album"} items={q.data?.albums.filter((x) => x.type === t)} render={(x) => <GetAlbumCard key={x.id} a={x} l={findTitle(theirs, x.title, x.type)} sub={year(x.releaseDate)} />} />)}
      <Shelf title="Fans also like" round items={q.data?.related} render={(x) => <GetArtistCard key={x.id} a={x} />} />
      <Credit />
      {a && <AddArtist open={adding} onClose={() => setAdding(false)} name={a.name} mbid={view.data?.mbid ?? null} cover={(g) => findTitle(q.data?.albums ?? [], g.title)?.cover ?? null} />}
      {entry && <ChooseAlbums open={choosing} onClose={() => setChoosing(false)} artistId={entry.id} name={entry.name} albums={theirs} cover={(l) => findTitle(q.data?.albums ?? [], l.title)?.cover ?? null} />}
    </Frame>
  );
}

export function GetAlbumPage({ id }: { id: number }) {
  const can = useCanGet(), q = useCatalogueAlbum(can ? id : 0), a = q.data;
  const view = useInLidarr(can ? a?.artistId : null);
  if (!can) return <Closed crumbs={[ROOT, "Album"]} />;
  if (q.isError) return <Frame crumbs={[ROOT, "Album"]}><Failed error={q.error} retry={() => void q.refetch()} /></Frame>;
  if (!a) return <Frame crumbs={[ROOT, "Album"]}><section className="mu-album"><span className="mu-album__cover"><span className="mu-skel mu-skel--cover" /></span></section></Frame>;
  return <AlbumBody a={a} l={findTitle(view.data?.albums ?? [], a.title, a.type)} />;
}
function AlbumBody({ a, l }: { a: NonNullable<ReturnType<typeof useCatalogueAlbum>["data"]>; l?: LidarrAlbum }) {
  const { navigate } = useRouter();
  const s = useStatus(a, l), mine = useOwned().album(a.artistName, a.title);
  return (
    <Frame crumbs={[a.artistId ? { label: a.artistName, to: getArtist(a.artistId) } : ROOT, a.title]}>
      <section className="mu-album">
        <span className="mu-album__cover"><Cover src={a.coverXl} icon="disc" /></span>
        <div className="mu-album__body">
          <span className="cx-label">{{ album: "Album", ep: "EP", single: "Single", compile: "Compilation" }[a.type]}</span>
          <h1 className="mu-album__title">{a.title}</h1>
          <span className="mu-album__facts">{a.artistId ? <button type="button" className="mu-link mu-album__artist" onClick={() => navigate(getArtist(a.artistId!))}>{a.artistName}</button> : <span className="mu-album__artist">{a.artistName}</span>}
            <span className="mu-sub">{[year(a.releaseDate), plural(a.tracks.length, "song"), longTime(a.duration), a.genres.slice(0, 3).join(", ")].filter(Boolean).join(" · ")}</span></span>
          <div className="mu-artist__actions">
            {mine ? <Button variant="primary" icon="play" onClick={() => navigate(albumTo(mine))}>Open in your library</Button>
              : <Button variant="primary" icon={s ? (s.done ? "check" : "clock") : "download"} disabled={!!s} onClick={() => void requestAlbum(a)}>{s?.text ?? "Request album"}</Button>}
            {s && !mine && <Button onClick={() => navigate("/requests")}>See requests</Button>}
          </div>
          {s?.done && !mine && <span className="mu-sub">Lidarr has it. It shows in your library after Navidrome's next scan.</span>}
        </div>
      </section>
      <Section title="Songs"><Previews tracks={a.tracks} album /></Section>
      {a.label && <p className="mu-credit">{a.label}</p>}
      <Credit />
    </Frame>
  );
}

const QUEUE: Record<string, string> = { downloading: "Downloading", importPending: "Waiting to import", importing: "Importing", importBlocked: "Needs a look in Lidarr", importFailed: "Couldn't import", failedPending: "Failed", failed: "Failed", imported: "Done", queued: "Queued", paused: "Paused", delay: "Waiting", warning: "Needs a look in Lidarr" };
export function RequestsPage() {
  const can = useCanGet(), q = useRequests(can, true), artists = useLidarrArtists(can);
  if (!can) return <Closed crumbs={[ROOT, "Requests"]} />;
  const r = q.data && { ...q.data, wanted: q.data.wanted.filter((w) => !q.data.queue.some((i) => normName(i.artistName) === normName(w.artistName) && normName(i.albumTitle) === normName(w.title))) };
  return (
    <Frame crumbs={[ROOT, "Requests"]} actions={getSession()?.admin ? <Button size="sm" variant="ghost" icon="refresh" onClick={() => void api.startScan().then(() => toast("Looking for new music"), (e) => toast(errText(e)))}>Scan library</Button> : undefined}>
      {q.isError && !r && <Failed error={q.error} retry={() => void q.refetch()} />}
      {q.isError && r && <p className="mu-error">{errText(q.error)}</p>}
      {r && (
        <Section title="Downloading now">
          {r.queue.length ? <ul className="mu-queue">{r.queue.map((i) => (
            <li key={i.id} className={`mu-queue__item${i.error ? " is-bad" : ""}`}>
              <span className="mu-queue__text"><strong>{i.albumTitle || "Unknown album"}</strong><span className="mu-sub">{[i.artistName, QUEUE[i.status] ?? i.status, i.size ? bytes(i.size) : null, i.timeLeft && i.progress < 1 ? `${i.timeLeft} left` : null].filter(Boolean).join(" · ")}</span>{i.error && <span className="mu-error">{i.error}</span>}</span>
              <span className="mu-queue__pct">{Math.round(i.progress * 100)}%</span>
              <span className="mu-progress__bar mu-queue__bar" aria-hidden><span style={{ width: `${Math.round(i.progress * 100)}%` }} /></span>
            </li>
          ))}</ul> : <p className="mu-sub">Nothing is downloading.</p>}
        </Section>
      )}
      {r && r.wanted.length > 0 && (
        <Section title={r.wantedTotal > 60 ? `Still looking for · newest ${r.wanted.length} of ${r.wantedTotal}` : `Still looking for · ${r.wanted.length}`}>
          <ul className="mu-queue">{r.wanted.map((w) => <li key={w.id} className="au-wanted"><span className="au-pick__art"><Cover src={w.cover} icon="disc" /></span><span className="mu-queue__text"><strong>{w.title}</strong><span className="mu-sub">{[w.artistName, year(w.releaseDate)].filter(Boolean).join(" · ")}</span></span></li>)}</ul>
        </Section>
      )}
      {r && !r.queue.length && !r.wanted.length && <Blank icon="check" title="You're all caught up">Albums you request show here until they arrive.</Blank>}
      {!!artists.data?.length && <p className="mu-credit">Lidarr follows {plural(artists.data.length, "artist")}. New music joins your library after Navidrome's next scan.</p>}
    </Frame>
  );
}

/* ------------------------------------------- pieces for the other pages */

/** Under your own search results: what you don't have. */
export function SearchMore({ q, kind }: { q: string; kind: string }) {
  const can = useCanGet(), own = useOwned(), r = useGetSearch(q, can && kind !== "song");
  if (!can || kind === "song") return null;
  const artists = kind === "album" ? [] : r.data?.artists.filter((a) => !own.artist(a.name)), albums = kind === "artist" ? [] : r.data?.albums.filter((a) => !own.album(a.artistName, a.title));
  if (r.isError) return <Section title="Not in your library"><p className="mu-error">{errText(r.error)}</p></Section>;
  if (r.data && !artists?.length && !albums?.length) return null;
  return (
    <div className="au-results au-more">
      <Shelf title="Artists you don't have" round items={artists} loading={r.isPending && kind !== "album"} render={(a) => <GetArtistCard key={a.id} a={a} />} />
      <Shelf title="Albums you don't have" items={albums} loading={r.isPending && kind !== "artist"} render={(a) => <GetAlbumCard key={a.id} a={a} />} />
      <Credit />
    </div>
  );
}

/** On your own artist pages: their releases you don't have. */
export function MissingAlbums({ name }: { name: string | undefined }) {
  const can = useCanGet(), own = useOwned(), { navigate } = useRouter();
  const id = useFindArtist(name, can).data?.id, all = useCatalogueAlbums(id);
  const missing = all.data?.filter((a) => a.type !== "single" && !own.album(a.artistName, a.title));
  if (!can || !id || !missing?.length) return null;
  return <section className="au-missing"><Shelf title="Not in your library" items={missing.slice(0, 30)} render={(a) => <GetAlbumCard key={a.id} a={a} sub={year(a.releaseDate)} />} /><Button size="sm" variant="ghost" className="au-fit" iconRight="arrow-up-right" onClick={() => navigate(getArtist(id))}>Everything by {name}</Button></section>;
}
