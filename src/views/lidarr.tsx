import { useEffect, useState } from "react";
import { Badge, Button, Input, Toggle } from "@cortex/ui";
import { MONITOR_OPTIONS, type LidarrSettings } from "../../shared/music";
import { useDialog } from "../lib/Dialog";
import { lidarr, useGet, useLidarrOptions } from "../lib/get";
import { errText, toast } from "../lib/toast";
import { PlaceFields } from "./request";

/** Settings, for Navidrome admins: where Lidarr is and what new requests use. */
export function LidarrSettingsBox() {
  const q = useGet(), dialog = useDialog();
  const s = q.data?.settings ?? null, on = !!q.data?.connected;
  const options = useLidarrOptions(on && !!q.data?.admin);
  const [url, setUrl] = useState(s?.url ?? "");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setUrl(s?.url ?? ""), [s?.url]);
  if (q.isError) return <p className="mu-error au-set__note">{errText(q.error)}</p>;
  if (!q.data) return <p className="au-set__note">Loading…</p>;
  const run = async (what: string, f: () => Promise<string | null>) => { setBusy(what); setMsg(null); try { const text = await f(); setMsg(text ? { ok: true, text } : null); } catch (e) { setMsg({ ok: false, text: errText(e) }); } finally { setBusy(""); } };
  const form = () => ({ url: url.trim() || undefined, apiKey: key.trim() || undefined });
  const set = (p: Partial<LidarrSettings>) => void lidarr.save(p).catch((e) => toast(errText(e)));
  const moved = !!url.trim() && url.trim() !== s?.url, ready = on ? moved || !!key.trim() : !!url.trim() && !!key.trim();
  return (
    <>
      <form className="mu-conn mu-conn__form au-set__note" onSubmit={(e) => { e.preventDefault(); if (ready) void run("save", async () => { await lidarr.save(form()); setKey(""); return on ? "Saved." : "Connected. You can request music now."; }); }}>
        <div className="mu-conn__status"><Badge tone={on ? "positive" : "neutral"} dot>{on ? "Connected" : "Not connected"}</Badge>{s?.version && <span className="mu-sub">Lidarr {s.version}</span>}</div>
        <Input label="Lidarr's address" name="lidarr-url" inputMode="url" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder="http://192.168.1.20:8686" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Input label="API key" name="lidarr-key" type="password" autoComplete="off" placeholder={on ? "Saved. Paste a new key to replace it" : ""} value={key} onChange={(e) => setKey(e.target.value)} hint="In Lidarr: Settings, General, Security. It stays on your server and is never shown again." />
        <div className="mu-conn__row">
          <Button type="submit" variant="primary" disabled={!!busy || !ready}>{busy === "save" ? "Checking…" : on ? "Save" : "Connect"}</Button>
          <Button type="button" disabled={!!busy || (!on && !ready)} onClick={() => void run("test", async () => { const r = await lidarr.test(form()); return `Lidarr answered${r.version ? ` (version ${r.version})` : ""}.`; })}>{busy === "test" ? "Testing…" : "Test"}</Button>
          {on && <Button type="button" variant="ghost" disabled={!!busy} onClick={async () => { if (await dialog.confirm("Disconnect Lidarr? Audium forgets its address and key. Nothing changes in Lidarr.", { confirmLabel: "Disconnect", danger: true })) void run("off", async () => { await lidarr.disconnect(); setKey(""); return null; }); }}>Disconnect</Button>}
        </div>
        {msg && <p className={msg.ok ? "mu-ok" : "mu-error"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </form>
      {on && s && <>
        <div className="au-set__note au-set__places">
          {options.data && <PlaceFields options={options.data} value={s} onChange={set} />}
          {options.data && !options.data.rootFolders.length && <p className="mu-error">Lidarr has no folder for music yet. Add one in Lidarr: Settings, Media Management.</p>}
          {options.isError && <p className="mu-error">{errText(options.error)}</p>}
          <label className="mu-field"><span className="cx-label">When adding an artist, download</span><select className="cx-select" value={s.monitor} onChange={(e) => set({ monitor: e.target.value as LidarrSettings["monitor"] })}>{MONITOR_OPTIONS.filter((m) => m.id !== "pick").map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
        </div>
        <div className="au-set__line"><span><strong>Search straight away</strong><span>Lidarr looks for an artist's music as soon as you add them.</span></span><div><Toggle checked={!!s.searchOnAdd} onChange={(searchOnAdd) => set({ searchOnAdd })} /></div></div>
        <div className="au-set__line"><span><strong>Let everyone request music</strong><span>Off means only Navidrome admins can.</span></span><div><Toggle checked={!!s.everyone} onChange={(everyone) => set({ everyone })} /></div></div>
      </>}
    </>
  );
}
