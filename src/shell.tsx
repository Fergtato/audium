import { useEffect, useRef, useSyncExternalStore } from "react";
import { attachSwipeBack, Button, Icon, isLayerOpen, PhoneBar, Sidebar, usePhone, useTheme, type IconName } from "hexium";
import { getSession, onSession } from "./lib/api";
import { usePlaylists } from "./lib/data";
import { loadDownloads, useDownloads } from "./lib/downloads";
import { isIOS } from "./lib/format";
import { stopPreview, useCanGet, useRequests } from "./lib/get";
import { loadLibrary, useLibrary } from "./lib/library";
import { usePrefs } from "./lib/prefs";
import { useRouter } from "./lib/router";
import { clearToast, useToast } from "./lib/toast";
import { Mark } from "./mark";
import { Menus, openAdd } from "./menu";
import { MiniPlayer, NowPlaying, PlayerBar, SidePanel } from "./player/ui";
import { cycleRepeat, flushScrobbles, next, player, position, prev, seek, setShuffle, setVolume, toggle, toggleMute, usePlayer } from "./player/engine";
import { toggleSide } from "./player/open";
import { AlbumPage, ArtistPage, GenrePage, MixPage, PlaylistPage } from "./views/detail";
import { GetAlbumPage, GetArtistPage, GetPage, RequestsPage } from "./views/get";
import { Home } from "./views/home";
import { DownloadsPage, LibraryPage, LikedPage, RadioPage, StatsPage } from "./views/library";
import { Login } from "./views/login";
import { SearchPage } from "./views/search";
import { SettingsPage } from "./views/settings";

function Page() {
  const { path } = useRouter();
  const [, a, raw, sub] = path.split("/");
  const id = raw ? decodeURIComponent(raw) : "";
  switch (a) {
    case "search": return <SearchPage />;
    case "library": return <LibraryPage />;
    case "liked": return <LikedPage />;
    case "downloads": return <DownloadsPage />;
    case "radio": return <RadioPage />;
    case "stats": return <StatsPage />;
    case "settings": return <SettingsPage />;
    case "get": return raw === "artist" ? <GetArtistPage key={sub} id={Number(sub)} /> : raw === "album" ? <GetAlbumPage key={sub} id={Number(sub)} /> : <GetPage />;
    case "requests": return <RequestsPage />;
    case "album": return <AlbumPage key={id} id={id} />;
    case "artist": return <ArtistPage key={id} id={id} />;
    case "playlist": return <PlaylistPage key={id} id={id} />;
    case "mix": return <MixPage key={id} id={id} />;
    case "genre": return <GenrePage key={id} name={id} />;
    default: return <Home />;
  }
}

function Side() {
  const { path, search, navigate } = useRouter();
  const lists = usePlaylists().data ?? [];
  const lib = useLibrary(), dl = useDownloads();
  const can = useCanGet(), reqs = useRequests(can).data;
  const tab = new URLSearchParams(search).get("tab") ?? "playlists";
  return (
    <Sidebar
      title={<span className="au-brand"><Mark size={22} />Audium</span>}
      active={path === "/library" ? `/library?tab=${tab}` : path}
      onSelect={(id) => (id === "new" ? openAdd([]) : navigate(id))}
      sections={[
        { items: [{ id: "/", label: "Home", icon: "home" }, { id: "/search", label: "Search", icon: "search", kbd: "/" }, { id: "/stats", label: "Your listening", icon: "chart" }] },
        { label: "Library", items: [
          { id: "/liked", label: "Liked songs", icon: "heart" }, { id: "/library?tab=albums", label: "Albums", icon: "disc" }, { id: "/library?tab=artists", label: "Artists", icon: "user" },
          { id: "/library?tab=songs", label: "Songs", icon: "music", count: lib.songs.length || undefined }, { id: "/radio", label: "Radio", icon: "radio" },
          { id: "/downloads", label: "Downloads", icon: "download", count: Object.keys(dl.items).length || undefined },
        ] },
        ...(can ? [{ label: "New music", items: [{ id: "/get", label: "Get music", icon: "sparkle" as IconName }, { id: "/requests", label: "Requests", icon: "inbox" as IconName, count: reqs?.queue.length || undefined }] }] : []),
        { label: "Playlists", items: [{ id: "/library?tab=playlists", label: "All playlists", icon: "grid" }, ...lists.map((p) => ({ id: `/playlist/${p.id}`, label: p.name, icon: "list" as IconName, count: p.songCount }))], add: "New playlist", onAdd: () => openAdd([]) },
      ]}
      footer={<button type="button" className="cx-nav" aria-current={path === "/settings" ? "page" : undefined} onClick={() => navigate("/settings")}><Icon name="sliders" size={16} /><span className="cx-nav__label">Settings</span></button>}
    />
  );
}

const NAV: { id: string; label: string; icon: IconName }[] = [{ id: "/", label: "Home", icon: "home" }, { id: "/search", label: "Search", icon: "search" }, { id: "/library", label: "Library", icon: "list" }];
/* Each tab goes back to where you left it; pressing the open one again returns to its start. */
const last: Record<string, string> = {};
let tabNow = "/";
function Dock() {
  const { path, search, navigate } = useRouter();
  if (NAV.some((v) => v.id === path)) tabNow = path;
  last[tabNow] = path + search;
  const open = (to: string) => {
    if (tabNow !== to) { tabNow = to; return navigate(last[to] ?? to); }
    if (path !== to) return navigate(to);
    document.querySelector(".cx-canvas")?.scrollTo({ top: 0, behavior: "smooth" });
    if (to === "/search") window.dispatchEvent(new Event("audium:search"));
  };
  return <PhoneBar className="au-dock" items={NAV} active={tabNow} onSelect={open}><MiniPlayer /></PhoneBar>;
}

function Toast() {
  const t = useToast();
  if (!t) return null;
  return <div key={t.id} className="cx-toast cx-floating au-toast" role="status"><span className="cx-toast__text">{t.text}</span>{t.action && <Button size="sm" variant="ghost" onClick={() => { t.action!.run(); clearToast(); }}>{t.action.label}</Button>}</div>;
}

function useKeys() {
  const { navigate } = useRouter();
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.matches("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " && el.matches("button, a, [role=menuitem]") && el.matches(":focus-visible")) return;
      const s = player();
      const acts: Record<string, () => void> = {
        " ": toggle, k: toggle, n: () => next(), p: prev, ArrowRight: () => seek(position() + 5), ArrowLeft: () => seek(position() - 5), s: () => setShuffle(!s.shuffle), r: cycleRepeat, m: toggleMute,
        "+": () => setVolume(s.volume + 0.05), "-": () => setVolume(s.volume - 0.05), q: () => toggleSide("queue"), l: () => toggleSide("lyrics"),
        "/": () => { navigate("/search"); setTimeout(() => window.dispatchEvent(new Event("audium:search")), 60); },
      };
      const f = acts[e.key];
      if (!f || (e.key.startsWith("Arrow") && isLayerOpen() && !document.querySelector(".au-full"))) return;
      e.preventDefault(); f();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}

export function App() {
  const session = useSyncExternalStore(onSession, getSession);
  useTheme(usePrefs().theme, "audium.theme");
  return session ? <Main key={session.user} /> : <Login />;
}
function Main() {
  const phone = usePhone();
  const main = useRef<HTMLElement>(null);
  const has = usePlayer((s) => s.index >= 0 || !!s.station);
  useKeys();
  useEffect(() => {
    void loadDownloads(); void flushScrobbles();
    const t = setTimeout(() => void loadLibrary(), 600);
    const again = () => { if (document.visibilityState === "visible") void loadLibrary(); };
    document.addEventListener("visibilitychange", again);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", again); };
  }, []);
  // An app opened from the home screen has no browser swipe; Safari itself does.
  useEffect(() => {
    const installed = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    if (!main.current || !installed || !isIOS) return;
    return attachSwipeBack(main.current, () => ((history.state as { audiumIdx?: number } | null)?.audiumIdx ?? 0) > 0, isLayerOpen);
  }, [phone]);
  useEffect(() => { document.documentElement.toggleAttribute("data-player", has); }, [has]);
  const playing = usePlayer((s) => s.playing);
  useEffect(() => { if (playing) stopPreview(); }, [playing]);
  return (
    <div className="au-app">
      <div className="cx-shell">
        {!phone && <Side />}
        <main className="cx-main" ref={main}><Page /></main>
        {!phone && <SidePanel />}
      </div>
      {phone ? <Dock /> : <PlayerBar />}
      <NowPlaying />
      <Menus />
      <Toast />
    </div>
  );
}
