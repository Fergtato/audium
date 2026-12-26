import { useEffect, useState } from "react";
import { Button, Segmented, SettingsGroup, SettingsRow, ThemeSettings, Toggle, useDialog } from "hexium";
import { api, getSession, setSession } from "../lib/api";
import { queryClient } from "../lib/data";
import { bytes, plural } from "../lib/format";
import { loadLibrary, resetLibrary, useLibrary } from "../lib/library";
import { setPrefs, usePrefs } from "../lib/prefs";
import { useRouter } from "../lib/router";
import { errText, toast } from "../lib/toast";
import { EQ_BANDS, stopAll, volumeWorks } from "../player/engine";
import { Frame, Slider } from "../ui";
import { LidarrSettingsBox } from "./lidarr";

const Q = [["original", "Original"], ["320", "320"], ["192", "192"], ["128", "128"]].map(([value, label]) => ({ value, label }));
const EQ_PRESETS: Record<string, number[]> = { Flat: [0, 0, 0, 0, 0, 0], Bass: [6, 4, 1, 0, 0, 1], Vocal: [-2, -1, 2, 4, 3, 0], Bright: [0, 0, 0, 1, 4, 5], Loudness: [5, 2, 0, 0, 2, 4] };

export function SettingsPage() {
  const p = usePrefs(), lib = useLibrary(), dialog = useDialog();
  const { navigate } = useRouter();
  const me = getSession();
  const [used, setUsed] = useState<number | null>(null);
  useEffect(() => { void navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? null)); }, []);
  return (
    <Frame crumbs={[{ label: "Home", to: "/" }, "Settings"]}>
      <SettingsGroup title="Sound">
        <SettingsRow name="Streaming quality" hint="Original plays your files as they are. A number converts to MP3 at that many kbps, which saves mobile data."><Segmented size="sm" value={p.quality} onChange={(v) => setPrefs({ quality: v as typeof p.quality })} options={Q} /></SettingsRow>
        <SettingsRow name="Download quality"><Segmented size="sm" value={p.downloadQuality} onChange={(v) => setPrefs({ downloadQuality: v as typeof p.quality })} options={Q} /></SettingsRow>
        <SettingsRow name="Keep playing" hint="When your music ends, carry on with similar songs."><Toggle checked={p.autoplay} onChange={(autoplay) => setPrefs({ autoplay })} /></SettingsRow>
        <SettingsRow name="Load the next song early" hint="Shortens the gap between songs and rides out weak signal."><Toggle checked={p.preload} onChange={(preload) => setPrefs({ preload })} /></SettingsRow>
        {volumeWorks ? (
          <>
            <SettingsRow name="Crossfade" hint={p.crossfade ? `${p.crossfade} seconds. Albums that run on stay joined.` : "Off"}><div className="au-set__slide"><Slider label="Crossfade" value={p.crossfade} max={12} text={`${p.crossfade} seconds`} onChange={(v) => setPrefs({ crossfade: Math.round(v) })} /></div></SettingsRow>
            <SettingsRow name="Level volume" hint="Uses the ReplayGain tags in your files."><Segmented size="sm" value={p.replayGain} onChange={(v) => setPrefs({ replayGain: v as typeof p.replayGain })} options={[{ value: "off", label: "Off" }, { value: "track", label: "Song" }, { value: "album", label: "Album" }]} /></SettingsRow>
            <SettingsRow name="Equaliser"><Toggle checked={!!p.eq} onChange={(on) => setPrefs({ eq: on ? [0, 0, 0, 0, 0, 0] : null })} /></SettingsRow>
            {p.eq && (
              <div className="au-eq">
                <div className="mu-chips">{Object.entries(EQ_PRESETS).map(([n, v]) => <button key={n} type="button" className="mu-chip" aria-pressed={v.join() === p.eq!.join()} onClick={() => setPrefs({ eq: v })}>{n}</button>)}</div>
                {EQ_BANDS.map((f, i) => <div key={f} className="au-eq__band"><span className="mu-sub">{f >= 1000 ? `${f / 1000}k` : f} Hz</span><Slider label={`${f} hertz`} value={p.eq![i] + 12} max={24} text={`${p.eq![i]} dB`} onChange={(v) => setPrefs({ eq: p.eq!.map((x, k) => (k === i ? Math.round(v) - 12 : x)) })} /><span className="mu-sub">{p.eq![i] > 0 ? "+" : ""}{p.eq![i]}</span></div>)}
              </div>
            )}
          </>
        ) : <p className="cx-set__note">Crossfade, volume levelling and the equaliser aren't offered here: iPhone and iPad don't let web apps control volume, and stop processed sound when the screen locks.</p>}
        <SettingsRow name="Count my plays" hint="Sends plays to Navidrome, which passes them to Last.fm or ListenBrainz if you've linked them."><Toggle checked={p.scrobble} onChange={(scrobble) => setPrefs({ scrobble })} /></SettingsRow>
      </SettingsGroup>
      <ThemeSettings prefs={p.theme} onChange={(theme) => setPrefs({ theme })} />
      <SettingsGroup title="Library">
        <SettingsRow name={plural(lib.songs.length, "song")} hint={lib.loading ? `Reading: ${lib.progress.toLocaleString()} so far` : lib.at ? `Read ${new Date(lib.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : undefined}><Button size="sm" icon="refresh" disabled={lib.loading} onClick={() => void loadLibrary(true).then(() => { void queryClient.invalidateQueries(); toast("Library is up to date"); })}>Refresh</Button></SettingsRow>
        {me?.admin && <SettingsRow name="Scan for new music" hint="Asks Navidrome to look through its folders."><Button size="sm" onClick={() => void api.startScan().then(() => toast("Scan started"), (e) => toast(errText(e)))}>Scan</Button></SettingsRow>}
        <SettingsRow name="Downloads" hint={used !== null ? `Audium uses ${bytes(used)} on this device` : undefined}><Button size="sm" onClick={() => navigate("/downloads")}>Manage</Button></SettingsRow>
      </SettingsGroup>
      {me?.admin && <SettingsGroup title="Lidarr: get new music"><LidarrSettingsBox /></SettingsGroup>}
      <SettingsGroup title="Account">
        <SettingsRow name={me?.name ?? ""} hint={me?.admin ? "Admin" : `Signed in as ${me?.user}`}><Button size="sm" icon="logout" onClick={async () => { if (await dialog.confirm("Sign out of Audium on this device? Downloads stay here for next time.", { confirmLabel: "Sign out" })) { stopAll(); resetLibrary(); queryClient.clear(); setSession(null); navigate("/", { replace: true }); } }}>Sign out</Button></SettingsRow>
      </SettingsGroup>
    </Frame>
  );
}
