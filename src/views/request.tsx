import { useEffect, useMemo, useState } from "react";
import { Button, Icon, Modal, Toggle } from "@cortex/ui";
import { MONITOR_OPTIONS, type LidarrAlbum, type LidarrOptions, type MonitorOption, type ReleaseGroup } from "../../shared/music";
import { lidarr, useGet, useLidarrOptions, useReleaseGroups } from "../lib/get";
import { errText, toast } from "../lib/toast";

/* From Cortex: adding an artist to Lidarr, and choosing which of an artist's albums it downloads. */

type Kind = "Album" | "EP" | "Single" | "Other";
const KINDS: Kind[] = ["Album", "EP", "Single", "Other"];
const LABEL: Record<Kind, string> = { Album: "Albums", EP: "EPs", Single: "Singles", Other: "Other" };
const kindOf = (t: string): Kind => (t === "Album" || t === "EP" || t === "Single" ? t : "Other");
interface Item { key: string; title: string; type: Kind; secondary: string[]; date: string; cover: string | null; note?: string }

function Picker({ items, picked, setPicked }: { items: Item[]; picked: Set<string>; setPicked: (s: Set<string>) => void }) {
  const [kinds, setKinds] = useState<Set<Kind>>(new Set(["Album", "EP"]));
  const [extras, setExtras] = useState(false);
  const plain = (i: Item) => extras || !i.secondary.length;
  const shown = items.filter((i) => (kinds.has(i.type) && plain(i)) || picked.has(i.key));
  const flip = <T,>(s: Set<T>, k: T) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; };
  return (
    <div className="mu-pick">
      <div className="mu-pick__bar">
        <div className="mu-chips">{KINDS.map((k) => { const n = items.filter((i) => i.type === k && plain(i)).length; return n ? <button key={k} type="button" className="mu-chip" aria-pressed={kinds.has(k)} onClick={() => setKinds(flip(kinds, k))}>{LABEL[k]} <span className="mu-chip__n">{n}</span></button> : null; })}</div>
        <Toggle checked={extras} onChange={setExtras} label="Live and compilations" />
      </div>
      <div className="mu-pick__tools">
        <span className="mu-sub">{picked.size} chosen of {items.length}</span>
        <Button size="sm" variant="ghost" disabled={!shown.length} onClick={() => setPicked(new Set([...picked, ...shown.map((i) => i.key)]))}>Choose all shown</Button>
        <Button size="sm" variant="ghost" disabled={!picked.size} onClick={() => setPicked(new Set())}>Clear</Button>
      </div>
      <ul className="mu-pick__list">
        {shown.map((i) => (
          <li key={i.key}>
            <button type="button" role="checkbox" aria-checked={picked.has(i.key)} className={`mu-pick__item${picked.has(i.key) ? " is-on" : ""}`} onClick={() => setPicked(flip(picked, i.key))}>
              <span className="mu-pick__box" aria-hidden>{picked.has(i.key) && <Icon name="check" size={11} strokeWidth={2.5} />}</span>
              <span className="mu-pick__art">{i.cover ? <img src={i.cover} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} /> : <Icon name="music" size={14} />}</span>
              <span className="mu-pick__text"><span className="mu-pick__title">{i.title}</span><span className="mu-sub">{[i.date.slice(0, 4), i.type === "Other" ? null : i.type, ...i.secondary, i.note].filter(Boolean).join(" · ")}</span></span>
            </button>
          </li>
        ))}
        {!shown.length && <li className="mu-sub mu-pick__none">Nothing of these kinds. Turn on another kind above.</li>}
      </ul>
    </div>
  );
}

export interface Places { qualityProfileId?: number | null; metadataProfileId?: number | null; rootFolder?: string | null }
/** Lidarr's quality profile, metadata profile and folder. */
export function PlaceFields({ options: o, value: v, onChange }: { options: LidarrOptions; value: Places; onChange: (p: { qualityProfileId?: number; metadataProfileId?: number; rootFolder?: string }) => void }) {
  const Pick = ({ label, value, options, set }: { label: string; value: string | number | null | undefined; options: [string | number, string][]; set: (v: string) => void }) => (
    <label className="mu-field"><span className="cx-label">{label}</span><select className="cx-select" value={value ?? ""} onChange={(e) => e.target.value && set(e.target.value)}>{!value && <option value="">Choose…</option>}{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
  );
  return (
    <div className="mu-add__selects">
      {Pick({ label: "Quality profile", value: v.qualityProfileId, options: o.qualityProfiles.map((p) => [p.id, p.name]), set: (x) => onChange({ qualityProfileId: Number(x) }) })}
      {Pick({ label: "Metadata profile", value: v.metadataProfileId, options: o.metadataProfiles.map((p) => [p.id, p.name]), set: (x) => onChange({ metadataProfileId: Number(x) }) })}
      {Pick({ label: "Folder", value: v.rootFolder, options: o.rootFolders.map((f) => [f.path, f.path]), set: (rootFolder) => onChange({ rootFolder }) })}
    </div>
  );
}

export function AddArtist({ open, onClose, name, mbid, cover }: { open: boolean; onClose: () => void; name: string; mbid: string | null; cover: (g: ReleaseGroup) => string | null }) {
  const set = useGet().data?.settings;
  const options = useLidarrOptions(open);
  const [monitor, setMonitor] = useState<MonitorOption>("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(true);
  const [more, setMore] = useState(false);
  const [place, setPlace] = useState<Places>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups = useReleaseGroups(mbid, open && monitor === "pick");
  useEffect(() => {
    if (!open || !set) return;
    setMonitor(set.monitor ?? "all"); setSearch(set.searchOnAdd ?? true); setPicked(new Set()); setError(null);
    setPlace({ qualityProfileId: set.qualityProfileId, metadataProfileId: set.metadataProfileId, rootFolder: set.rootFolder });
  }, [open]);
  const items = useMemo<Item[]>(() => (groups.data ?? []).map((g: ReleaseGroup) => ({ key: g.mbid, title: g.title, type: kindOf(g.type), secondary: g.secondaryTypes, date: g.releaseDate, cover: cover(g) ?? `https://coverartarchive.org/release-group/${g.mbid}/front-250` })), [groups.data]);
  const placed = place.qualityProfileId && place.metadataProfileId && place.rootFolder;
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await lidarr.add({ mbid: mbid!, monitor, albums: monitor === "pick" ? [...picked] : [], search: search && monitor !== "none", qualityProfileId: place.qualityProfileId!, metadataProfileId: place.metadataProfileId!, rootFolder: place.rootFolder! });
      toast(search && monitor !== "none" ? `Added ${name}. Lidarr is searching` : `Added ${name} to Lidarr`);
      onClose();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} size={monitor === "pick" ? "lg" : "md"} dismissable={!busy} title={`Add ${name}`} subtitle="Lidarr downloads what you choose here."
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" onClick={() => void submit()} disabled={busy || !mbid || !placed || (monitor === "pick" && !picked.size)}>{busy ? "Adding…" : monitor === "pick" && picked.size ? `Add with ${picked.size} ${picked.size === 1 ? "album" : "albums"}` : "Add to Lidarr"}</Button></>}>
      <div className="mu-add">
        {!mbid && <p className="mu-error">Couldn't match this artist on MusicBrainz, which Lidarr needs.</p>}
        <fieldset className="mu-add__monitor">
          <legend className="cx-label">Download</legend>
          {MONITOR_OPTIONS.map((o) => (
            <label key={o.id} className={`mu-radio${monitor === o.id ? " is-on" : ""}`}>
              <input type="radio" name="monitor" value={o.id} checked={monitor === o.id} onChange={() => setMonitor(o.id)} /><span className="mu-radio__dot" aria-hidden />
              <span className="mu-radio__text"><span>{o.label}</span><span className="mu-sub">{o.hint}</span></span>
            </label>
          ))}
        </fieldset>
        {monitor === "pick" && mbid && (groups.isPending ? <p className="mu-sub">Reading the discography from MusicBrainz…</p> : groups.isError ? <p className="mu-error">{errText(groups.error)}</p> : <Picker items={items} picked={picked} setPicked={setPicked} />)}
        {monitor !== "none" && <Toggle checked={search} onChange={setSearch} label="Start searching now" />}
        <div className="mu-add__more">
          <button type="button" className="mu-link" aria-expanded={more} onClick={() => setMore(!more)}><Icon name={more ? "chevron-down" : "chevron-right"} size={12} /> Quality and folder</button>
          {(more || (options.data && !placed)) && options.data && <PlaceFields options={options.data} value={place} onChange={(p) => setPlace({ ...place, ...p })} />}
          {options.isError && <p className="mu-error">{errText(options.error)}</p>}
        </div>
        {error && <p className="mu-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

export function ChooseAlbums({ open, onClose, artistId, name, albums, cover }: { open: boolean; onClose: () => void; artistId: number; name: string; albums: LidarrAlbum[]; cover: (a: LidarrAlbum) => string | null }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setPicked(new Set(albums.filter((a) => a.monitored).map((a) => String(a.id)))); setError(null); } }, [open]);
  const items: Item[] = albums.map((a) => ({ key: String(a.id), title: a.title, type: kindOf(a.type), secondary: a.secondaryTypes, date: a.releaseDate, cover: a.cover ?? cover(a), note: a.downloaded.files ? `${a.downloaded.files} of ${a.downloaded.wanted || a.downloaded.total} songs` : undefined }));
  const on = albums.filter((a) => picked.has(String(a.id)) && !a.monitored).map((a) => a.id), off = albums.filter((a) => !picked.has(String(a.id)) && a.monitored).map((a) => a.id);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      if (on.length) await lidarr.setAlbums(artistId, on, true, search);
      if (off.length) await lidarr.setAlbums(artistId, off, false, false);
      toast("Saved"); onClose();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" dismissable={!busy} title={`${name}: albums to download`} subtitle="Unticking an album stops Lidarr looking for it. Songs you already have stay."
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" onClick={() => void save()} disabled={busy || (!on.length && !off.length)}>{busy ? "Saving…" : on.length || off.length ? `Save ${[on.length ? `${on.length} more` : "", off.length ? `${off.length} fewer` : ""].filter(Boolean).join(", ")}` : "Save"}</Button></>}>
      <div className="mu-add">
        <Picker items={items} picked={picked} setPicked={setPicked} />
        {on.length > 0 && <Toggle checked={search} onChange={setSearch} label="Search for the new ones now" />}
        {error && <p className="mu-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
