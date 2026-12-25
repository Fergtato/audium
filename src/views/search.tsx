import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, Icon, Segmented } from "@cortex/ui";
import { api } from "../lib/api";
import { useGenres } from "../lib/data";
import { plural } from "../lib/format";
import { useRouter } from "../lib/router";
import { readJson, writeJson } from "../lib/store";
import { SearchMore } from "./get";
import { AlbumCard, ArtistCard, Blank, Cover, Failed, Frame, Shelf, TrackList, albumTo, artistTo } from "../ui";

const RECENT = "audium.searches";
export function SearchPage() {
  const { search, navigate } = useRouter();
  const [q, setQ] = useState(() => new URLSearchParams(search).get("q") ?? "");
  const [dq, setDq] = useState(q.trim());
  const kind = new URLSearchParams(search).get("type") ?? "all";
  const [recent, setRecent] = useState<string[]>(() => readJson(RECENT, []));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 220); return () => clearTimeout(t); }, [q]);
  const put = (next: Record<string, string>) => {
    const p = new URLSearchParams({ q: dq, type: kind, ...next });
    if (!p.get("q")) p.delete("q");
    if (p.get("type") === "all") p.delete("type");
    navigate(`/search${p.size ? `?${p}` : ""}`, { replace: true });
  };
  useEffect(() => put({ q: dq }), [dq]);
  useEffect(() => { if (matchMedia("(hover: hover)").matches) input.current?.focus(); const f = () => input.current?.focus(); window.addEventListener("audium:search", f); return () => window.removeEventListener("audium:search", f); }, []);
  const n = kind === "all" ? { artist: 12, album: 18, song: 8 } : { artist: kind === "artist" ? 100 : 0, album: kind === "album" ? 100 : 0, song: kind === "song" ? 200 : 0 };
  const r = useQuery({ enabled: !!dq, queryKey: ["search", dq, kind], queryFn: () => api.search(dq, n), placeholderData: keepPreviousData });
  const remember = () => { if (dq.length < 2) return; const next = [dq, ...recent.filter((x) => x.toLowerCase() !== dq.toLowerCase())].slice(0, 10); setRecent(next); writeJson(RECENT, next); };
  const d = dq ? r.data : undefined;
  const none = d && !d.artists.length && !d.albums.length && !d.songs.length;
  const low = dq.toLowerCase();
  const top = d && kind === "all" ? (d.artists.find((a) => a.name.toLowerCase().startsWith(low)) ? { kind: "Artist", a: d.artists.find((a) => a.name.toLowerCase().startsWith(low))! } : d.albums.find((a) => a.name.toLowerCase().startsWith(low)) ? { kind: "Album", b: d.albums.find((a) => a.name.toLowerCase().startsWith(low))! } : null) : null;
  return (
    <Frame crumbs={["Search"]}>
      <div className="au-search">
        <form role="search" className="cx-input au-search__box" action="." onSubmit={(e) => { e.preventDefault(); remember(); input.current?.blur(); }}>
          <Icon name="search" size={18} />
          <input ref={input} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Songs, artists, albums" aria-label="Search your library" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button type="button" className="au-icon" aria-label="Clear" onClick={() => { setQ(""); input.current?.focus(); }}><Icon name="x" size={16} /></button>}
        </form>
        {dq && <Segmented size="sm" value={kind} onChange={(type) => put({ type })} options={[{ value: "all", label: "All" }, { value: "song", label: "Songs" }, { value: "artist", label: "Artists" }, { value: "album", label: "Albums" }]} />}
      </div>
      {!dq && recent.length > 0 && (
        <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Recent searches</h2><Button size="sm" variant="ghost" onClick={() => { setRecent([]); writeJson(RECENT, []); }}>Clear</Button></header>
          <div className="mu-chips">{recent.map((x) => <button key={x} type="button" className="mu-chip" onClick={() => setQ(x)}><Icon name="clock" size={13} />{x}</button>)}</div></section>
      )}
      {!dq && <Genres />}
      {dq && r.isError && <Failed error={r.error} retry={() => void r.refetch()} />}
      {none && <Blank icon="search" title={`Nothing found for “${dq}”`}>Check the spelling, or try fewer words.</Blank>}
      {d && !none && (
        <div className="au-results" onClickCapture={remember}>
          {top && (
            <a className="au-top" href={top.a ? artistTo(top.a.id) : albumTo(top.b!.id)} onClick={(e) => { e.preventDefault(); navigate(top.a ? artistTo(top.a.id) : albumTo(top.b!.id)); }}>
              <span className="au-top__art">{top.a ? <Cover id={top.a.coverArt ?? `ar-${top.a.id}`} round icon="user" /> : <Cover id={top.b!.coverArt} />}</span>
              <span className="au-pick__text"><span className="cx-label">Top result</span><strong>{top.a?.name ?? top.b!.name}</strong><span className="mu-sub">{top.a ? "Artist" : `Album · ${top.b!.artist}`}</span></span>
              <Icon name="chevron-right" size={18} />
            </a>
          )}
          {d.songs.length > 0 && <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Songs</h2>{kind === "all" && d.songs.length >= 8 && <Button size="sm" variant="ghost" iconRight="arrow-up-right" onClick={() => put({ type: "song" })}>See all</Button>}</header><TrackList songs={d.songs} source={{ label: `Search: ${dq}` }} /></section>}
          {kind === "all" ? <><Shelf title="Artists" round items={d.artists} render={(a) => <ArtistCard key={a.id} a={a} />} /><Shelf title="Albums" items={d.albums} render={(a) => <AlbumCard key={a.id} a={a} />} /></>
            : <div className={`mu-grid${kind === "artist" ? " mu-grid--round" : ""}`}>{d.artists.map((a) => <ArtistCard key={a.id} a={a} />)}{d.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</div>}
        </div>
      )}
      {dq && <SearchMore q={dq} kind={kind} />}
    </Frame>
  );
}

function Genres() {
  const g = useGenres();
  const { navigate } = useRouter();
  if (!g.data?.length) return g.isPending ? null : <Blank icon="search" title="Search your library">Find any song, artist or album.</Blank>;
  return (
    <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Browse genres</h2></header>
      <div className="mu-genres au-genres">{g.data.slice(0, 60).map((x) => <GenreTile key={x.value} name={x.value} sub={plural(x.songCount, "song")} go={() => navigate(`/genre/${encodeURIComponent(x.value)}`)} />)}</div></section>
  );
}
function GenreTile({ name, sub, go }: { name: string; sub: string; go: () => void }) {
  const a = useQuery({ queryKey: ["genre-cover", name], queryFn: () => api.albums("byGenre", 1, 0, { genre: name }), staleTime: Infinity });
  return <button type="button" className="mu-genre" onClick={go}>{a.data?.[0]?.coverArt && <Cover id={a.data[0].coverArt} size={300} />}<span className="au-genre__t"><span className="au-clip">{name}</span><span className="mu-sub">{sub}</span></span></button>;
}
