import { useEffect, useState, type ReactNode } from "react";
import { ACCENT_PRESETS, BUILTIN_THEMES, Button, Icon, Segmented, Toggle, familyOf, loadThemeCatalog, type Theme } from "@cortex/ui";
import { api, getSession, setSession } from "../lib/api";
import { queryClient } from "../lib/data";
import { useDialog } from "../lib/Dialog";
import { bytes, plural } from "../lib/format";
import { loadLibrary, resetLibrary, useLibrary } from "../lib/library";
import { setPrefs, usePrefs } from "../lib/prefs";
import { useRouter } from "../lib/router";
import { errText, toast } from "../lib/toast";
import { EQ_BANDS, stopAll, volumeWorks } from "../player/engine";
import { Frame, Slider } from "../ui";
import { LidarrSettingsBox } from "./lidarr";

const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="mu-row au-set"><header className="mu-row__head"><h2 className="cx-label">{title}</h2></header><div className="au-set__box">{children}</div></section>;
const Line = ({ name, hint, children }: { name: string; hint?: string; children: ReactNode }) => <div className="au-set__line"><span><strong>{name}</strong>{hint && <span>{hint}</span>}</span><div>{children}</div></div>;
const Q = [["original", "Original"], ["320", "320"], ["192", "192"], ["128", "128"]].map(([value, label]) => ({ value, label }));
const EQ_PRESETS: Record<string, number[]> = { Flat: [0, 0, 0, 0, 0, 0], Bass: [6, 4, 1, 0, 0, 1], Vocal: [-2, -1, 2, 4, 3, 0], Bright: [0, 0, 0, 1, 4, 5], Loudness: [5, 2, 0, 0, 2, 4] };

export function SettingsPage() {
  const p = usePrefs(), lib = useLibrary(), dialog = useDialog();
  const { navigate } = useRouter();
  const me = getSession();
  const [themes, setThemes] = useState<Record<string, Theme>>(BUILTIN_THEMES);
  const [used, setUsed] = useState<number | null>(null);
  useEffect(() => { void loadThemeCatalog().then(setThemes); void navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? null)); }, []);
  const families = new Map<string, [string, Theme][]>();
  for (const [id, t] of Object.entries(themes)) families.set(familyOf(t), [...(families.get(familyOf(t)) ?? []), [id, t]]);
  return (
    <Frame crumbs={[{ label: "Home", to: "/" }, "Settings"]}>
      <Group title="Sound">
        <Line name="Streaming quality" hint="Original plays your files as they are. A number converts to MP3 at that many kbps, which saves mobile data."><Segmented size="sm" value={p.quality} onChange={(v) => setPrefs({ quality: v as typeof p.quality })} options={Q} /></Line>
        <Line name="Download quality"><Segmented size="sm" value={p.downloadQuality} onChange={(v) => setPrefs({ downloadQuality: v as typeof p.quality })} options={Q} /></Line>
        <Line name="Keep playing" hint="When your music ends, carry on with similar songs."><Toggle checked={p.autoplay} onChange={(autoplay) => setPrefs({ autoplay })} /></Line>
        <Line name="Load the next song early" hint="Shortens the gap between songs and rides out weak signal."><Toggle checked={p.preload} onChange={(preload) => setPrefs({ preload })} /></Line>
        {volumeWorks ? (
          <>
            <Line name="Crossfade" hint={p.crossfade ? `${p.crossfade} seconds. Albums that run on stay joined.` : "Off"}><div className="au-set__slide"><Slider label="Crossfade" value={p.crossfade} max={12} text={`${p.crossfade} seconds`} onChange={(v) => setPrefs({ crossfade: Math.round(v) })} /></div></Line>
            <Line name="Level volume" hint="Uses the ReplayGain tags in your files."><Segmented size="sm" value={p.replayGain} onChange={(v) => setPrefs({ replayGain: v as typeof p.replayGain })} options={[{ value: "off", label: "Off" }, { value: "track", label: "Song" }, { value: "album", label: "Album" }]} /></Line>
            <Line name="Equaliser"><Toggle checked={!!p.eq} onChange={(on) => setPrefs({ eq: on ? [0, 0, 0, 0, 0, 0] : null })} /></Line>
            {p.eq && (
              <div className="au-eq">
                <div className="mu-chips">{Object.entries(EQ_PRESETS).map(([n, v]) => <button key={n} type="button" className="mu-chip" aria-pressed={v.join() === p.eq!.join()} onClick={() => setPrefs({ eq: v })}>{n}</button>)}</div>
                {EQ_BANDS.map((f, i) => <div key={f} className="au-eq__band"><span className="mu-sub">{f >= 1000 ? `${f / 1000}k` : f} Hz</span><Slider label={`${f} hertz`} value={p.eq![i] + 12} max={24} text={`${p.eq![i]} dB`} onChange={(v) => setPrefs({ eq: p.eq!.map((x, k) => (k === i ? Math.round(v) - 12 : x)) })} /><span className="mu-sub">{p.eq![i] > 0 ? "+" : ""}{p.eq![i]}</span></div>)}
              </div>
            )}
          </>
        ) : <p className="au-set__note">Crossfade, volume levelling and the equaliser aren't offered here: iPhone and iPad don't let web apps control volume, and stop processed sound when the screen locks.</p>}
        <Line name="Count my plays" hint="Sends plays to Navidrome, which passes them to Last.fm or ListenBrainz if you've linked them."><Toggle checked={p.scrobble} onChange={(scrobble) => setPrefs({ scrobble })} /></Line>
      </Group>
      <Group title="Appearance">
        <Line name="Match the system" hint="Switches between a theme's light and dark versions."><Toggle checked={!!p.theme.follow} onChange={(follow) => setPrefs({ theme: { ...p.theme, follow } })} /></Line>
        <Line name="Accent"><div className="au-accents"><button type="button" className="mu-chip" aria-pressed={!p.theme.accent} onClick={() => setPrefs({ theme: { ...p.theme, accent: undefined } })}>Theme</button>{Object.entries(ACCENT_PRESETS).map(([n, c]) => <button key={n} type="button" className="au-accent" style={{ background: c }} aria-label={n} aria-pressed={p.theme.accent === c} onClick={() => setPrefs({ theme: { ...p.theme, accent: c } })}>{p.theme.accent === c && <Icon name="check" size={14} />}</button>)}</div></Line>
        <div className="au-themes">{[...families].map(([f, vs]) => (
          <div key={f} className="au-theme"><span className="cx-label">{f}</span><div>{vs.map(([id, t]) => <button key={id} type="button" className="au-swatch" aria-pressed={p.theme.themeId === id} title={t.name} aria-label={t.name} style={{ background: t.colors["bg-200"], borderColor: t.colors["line-300"], color: t.colors["ink-100"] }} onClick={() => setPrefs({ theme: { ...p.theme, themeId: id, accent: undefined, pair: { ...p.theme.pair, [t.mode]: id } } })}><span>Aa</span><i style={{ background: t.colors.accent }} /></button>)}</div></div>
        ))}</div>
      </Group>
      <Group title="Library">
        <Line name={plural(lib.songs.length, "song")} hint={lib.loading ? `Reading: ${lib.progress.toLocaleString()} so far` : lib.at ? `Read ${new Date(lib.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : undefined}><Button size="sm" icon="refresh" disabled={lib.loading} onClick={() => void loadLibrary(true).then(() => { void queryClient.invalidateQueries(); toast("Library is up to date"); })}>Refresh</Button></Line>
        {me?.admin && <Line name="Scan for new music" hint="Asks Navidrome to look through its folders."><Button size="sm" onClick={() => void api.startScan().then(() => toast("Scan started"), (e) => toast(errText(e)))}>Scan</Button></Line>}
        <Line name="Downloads" hint={used !== null ? `Audium uses ${bytes(used)} on this device` : undefined}><Button size="sm" onClick={() => navigate("/downloads")}>Manage</Button></Line>
      </Group>
      {me?.admin && <Group title="Lidarr: get new music"><LidarrSettingsBox /></Group>}
      <Group title="Account">
        <Line name={me?.name ?? ""} hint={me?.admin ? "Admin" : `Signed in as ${me?.user}`}><Button size="sm" icon="logout" onClick={async () => { if (await dialog.confirm("Sign out of Audium on this device? Downloads stay here for next time.", { confirmLabel: "Sign out" })) { stopAll(); resetLibrary(); queryClient.clear(); setSession(null); navigate("/", { replace: true }); } }}>Sign out</Button></Line>
      </Group>
    </Frame>
  );
}
