import { useEffect, useMemo, useState } from "react";
import { Button, Icon, usePhone } from "@cortex/ui";
import { coverUrl, getSession } from "../lib/api";
import { getAlbum, queryClient, useAlbums, useArtists, useNowPlaying, usePlaylists, useStarred } from "../lib/data";
import { seeded, shuffled, today } from "../lib/format";
import { useCanGet } from "../lib/get";
import { buildMixes, useLibrary } from "../lib/library";
import { useRouter } from "../lib/router";
import { findHandoff, playLater, takeHandoff, usePlayer, type Handoff } from "../player/engine";
import { AlbumCard, ArtistCard, Blank, Cover, Failed, Frame, MixCard, PlaylistCard, Shelf, Tile, albumTo, playlistTo } from "../ui";

let asked = false;
export function Home() {
  const { navigate } = useRouter();
  const phone = usePhone(), can = useCanGet();
  const newest = useAlbums("newest"), recent = useAlbums("recent"), frequent = useAlbums("frequent"), random = useAlbums("random");
  const lists = usePlaylists(), liked = useStarred(), artists = useArtists(), others = useNowPlaying();
  const lib = useLibrary();
  const mixes = useMemo(() => buildMixes(lib.songs), [lib.ready, lib.songs.length]);
  const [hand, setHand] = useState<Handoff | null>(null);
  const playing = usePlayer((s) => s.playing);
  useEffect(() => { if (!asked) { asked = true; void findHandoff().then(setHand); } }, []);
  const hero = recent.data?.[0] ?? newest.data?.[0];
  const played = !!recent.data?.length;
  const picks = useMemo(() => shuffled((artists.data ?? []).filter((a) => (a.albumCount ?? 0) > 0), seeded(today())).slice(0, 14), [artists.data]);
  const hour = new Date().getHours();
  const hello = hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const listening = (others.data ?? []).filter((n) => n.username !== getSession()?.user && n.minutesAgo < 10);
  const quick = [
    { to: "/liked", label: "Liked songs", art: <Tile icon="heart" /> },
    ...mixes.filter((m) => m.id === "on-repeat").map((m) => ({ to: `/mix/${m.id}`, label: m.name, art: <Tile icon={m.icon} /> })),
    ...(lists.data ?? []).slice(0, 3).map((p) => ({ to: playlistTo(p.id), label: p.name, art: <Cover id={p.coverArt} size={128} icon="list" /> })),
    ...(recent.data ?? []).slice(1, 8).map((a) => ({ to: albumTo(a.id), label: a.name, art: <Cover id={a.coverArt} size={128} /> })),
  ].slice(0, phone ? 6 : 8);
  if (newest.isError) return <Frame crumbs={["Home"]}><Failed error={newest.error} retry={() => void queryClient.invalidateQueries()} /></Frame>;
  const wash = hero && coverUrl(hero.coverArt, 300);
  return (
    <Frame crumbs={[hello]} actions={phone ? <>{can && <Button size="sm" variant="ghost" icon="sparkle" aria-label="Get music" onClick={() => navigate("/get")} />}<Button size="sm" variant="ghost" icon="chart" aria-label="Your listening" onClick={() => navigate("/stats")} /><Button size="sm" variant="ghost" icon="sliders" aria-label="Settings" onClick={() => navigate("/settings")} /></> : undefined}>
      {hand && !playing && (
        <div className="au-hand">
          <Icon name="refresh" size={16} />
          <span><strong>Carry on from {hand.by}</strong><span className="mu-sub">{hand.songs[hand.index]?.title} · {hand.songs[hand.index]?.artist}</span></span>
          <Button size="sm" variant="primary" onClick={() => { takeHandoff(hand); setHand(null); }}>Play</Button>
          <Button size="sm" variant="ghost" icon="x" aria-label="Dismiss" onClick={() => setHand(null)} />
        </div>
      )}
      {hero ? (
        <section className="mu-hero au-hero">
          {wash && <img className="mu-hero__wash" src={wash} alt="" aria-hidden />}
          <div className="mu-hero__body">
            <span className="cx-label mu-hero__kicker">{played ? "Jump back in" : "New in your library"}</span>
            <h1 className="mu-hero__title">{hero.name}</h1>
            <span className="mu-sub">{[hero.artist, hero.year].filter(Boolean).join(" · ")}</span>
            <div className="mu-hero__actions">
              <Button variant="primary" icon="play" onClick={() => void playLater(getAlbum(hero.id).then((x) => x.song!), { source: { label: hero.name, to: albumTo(hero.id) } })}>Play</Button>
              <Button onClick={() => navigate(albumTo(hero.id))}>Open album</Button>
            </div>
          </div>
          <span className="mu-hero__portrait"><Cover id={hero.coverArt} size={500} icon="disc" /></span>
        </section>
      ) : newest.isPending ? <section className="mu-hero is-skeleton" aria-hidden><span className="mu-skel mu-hero__skel" /></section>
        : <Blank title="Your library is empty">Add music to Navidrome's folder and it shows here after the next scan.</Blank>}
      <nav className="au-quick" aria-label="Shortcuts">
        {quick.map((q) => <a key={q.to} href={q.to} onClick={(e) => { e.preventDefault(); navigate(q.to); }}><span className="au-quick__art">{q.art}</span><span className="au-quick__label">{q.label}</span></a>)}
      </nav>
      <Shelf title="Made for you" items={mixes.length ? mixes : lib.ready ? [] : undefined} loading={!lib.ready && lib.loading} render={(m) => <MixCard key={m.id} m={m} />} />
      <Shelf title="Recently played" items={recent.data?.slice(1)} loading={recent.isPending} render={(a) => <AlbumCard key={a.id} a={a} />} />
      <Shelf title="New in your library" items={newest.data} loading={newest.isPending} to="/library?tab=albums&sort=newest" render={(a) => <AlbumCard key={a.id} a={a} />} />
      <Shelf title="Artists for today" round items={picks.length ? picks : artists.isPending ? undefined : []} loading={artists.isPending} to="/library?tab=artists" render={(a) => <ArtistCard key={a.id} a={a} />} />
      <Shelf title="Most played" items={frequent.data} loading={frequent.isPending} to="/library?tab=albums&sort=frequent" render={(a) => <AlbumCard key={a.id} a={a} />} />
      <Shelf title="Your playlists" items={lists.data} to="/library?tab=playlists" render={(p) => <PlaylistCard key={p.id} p={p} />} />
      <Shelf title="Saved albums" items={liked.data?.albums} render={(a) => <AlbumCard key={a.id} a={a} />} />
      <Shelf title="From the shelves" items={random.data} loading={random.isPending} action="Shuffle" onAction={() => void queryClient.invalidateQueries({ queryKey: ["albums", "random"] })} render={(a) => <AlbumCard key={a.id} a={a} />} />
      {listening.length > 0 && (
        <section className="mu-row"><header className="mu-row__head"><h2 className="cx-label">Listening now</h2></header>
          <ul className="au-people">{listening.map((n) => <li key={n.username + n.id}><span className="au-pick__art"><Cover id={n.coverArt} size={96} /></span><span className="au-pick__text"><strong>{n.username}</strong><span className="mu-sub">{n.title} · {n.artist}</span></span></li>)}</ul>
        </section>
      )}
    </Frame>
  );
}
