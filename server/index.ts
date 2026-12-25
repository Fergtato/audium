import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { z } from "zod";
import { findTitle, normName, type ArtistInLidarr, type GetState, type LidarrArtist, type Requests } from "../shared/music";
import * as dz from "./deezer";
import * as lid from "./lidarr";
import * as mb from "./musicbrainz";
import { outbound } from "./outbound";
import { data, save, type Pending } from "./store";

/*
 * Audium's small server: requests for new music, through Lidarr. Everything
 * else in the app talks to Navidrome directly. Each call carries the
 * person's Navidrome token, checked with Navidrome, so there are no accounts
 * here. Admins connect Lidarr; its key stays on this side.
 */

class Stop extends Error { constructor(message: string, public status = 400) { super(message); } }
const NAVIDROME = (process.env.NAVIDROME_URL || "http://127.0.0.1:4533").replace(/\/+$/, "");

/* -------------------------------------------------------------- people */

interface Person { user: string; admin: boolean }
const known = new Map<string, { at: number; p: Person }>();
async function whoIs(u: string, t: string, s: string): Promise<Person> {
  if (!u || !t || !s) throw new Stop("Sign in first.", 401);
  const key = createHash("sha256").update(JSON.stringify([u, t, s])).digest("hex");
  const hit = known.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.p;
  let r: any;
  try {
    r = (await outbound(`${NAVIDROME}/rest/getUser.view`, { "content-type": "application/x-www-form-urlencoded" }, { method: "POST", body: new URLSearchParams({ u, t, s, username: u, v: "1.16.1", c: "Audium", f: "json" }).toString(), timeoutMs: 10_000 })).json<any>()["subsonic-response"];
  } catch { throw new Stop("Couldn't reach Navidrome to check who you are.", 502); }
  if (r?.status !== "ok" || !r.user) throw new Stop("Sign in again.", 401);
  const p = { user: String(r.user.username), admin: r.user.adminRole === true };
  if (known.size > 500) known.clear();
  known.set(key, { at: Date.now(), p });
  return p;
}

/* -------------------------------------------------------------- lidarr */

const creds = (): lid.Creds => { if (!data.lidarr) throw new Stop("Lidarr isn't connected."); return { url: data.lidarr.url, apiKey: data.lidarr.apiKey }; };

let list: { at: number; all: Promise<LidarrArtist[]> } | null = null;
/** Lidarr's artists, read at most once a minute. */
function artists(fresh = false): Promise<LidarrArtist[]> {
  if (!fresh && list && Date.now() - list.at < 60_000) return list.all;
  const all = lid.artists(creds());
  const mine = (list = { at: Date.now(), all });
  all.catch(() => { if (list === mine) list = null; });
  return all;
}

const mbids = new Map<number, string>();
/** A catalogue artist's MusicBrainz id: MusicBrainz's own link, then Lidarr's search, then an exact name. */
async function resolve(deezerId: number, name: string): Promise<string | null> {
  const have = mbids.get(deezerId);
  if (have) return have;
  const id = (await mb.artistForDeezer(deezerId).catch(() => null)) ?? (name && data.lidarr ? await lid.lookupName(creds(), name).catch(() => null) : null) ?? (name ? await mb.artistByName(name).catch(() => null) : null);
  if (id) mbids.set(deezerId, id);
  return id;
}

const VARIOUS = "89ad4ac3-39f7-470e-963a-56509c546377"; // MusicBrainz's "Various Artists": adding it would mean every compilation there is
async function add(mbid: string, o: { monitor: z.infer<typeof Monitor>; albums: string[]; search: boolean; qualityProfileId?: number; metadataProfileId?: number; rootFolder?: string }): Promise<LidarrArtist> {
  if (mbid === VARIOUS) throw new Stop("Lidarr can't fetch compilations by various artists.");
  const have = (await artists(true)).find((a) => a.mbid === mbid);
  const pick = o.monitor === "pick";
  if (have) {
    if (pick) await later({ lidarrId: have.id, albums: o.albums, search: o.search, at: Date.now() });
    return have;
  }
  const d = data.lidarr!;
  const qualityProfileId = o.qualityProfileId ?? d.qualityProfileId, metadataProfileId = o.metadataProfileId ?? d.metadataProfileId, rootFolder = o.rootFolder ?? d.rootFolder;
  if (!qualityProfileId || !metadataProfileId || !rootFolder) throw new Stop("An admin needs to choose Lidarr's profiles and folder in Settings first.");
  if (rootFolder !== d.rootFolder && !(await lid.options(creds())).rootFolders.some((f) => f.path === rootFolder)) throw new Stop("That isn't one of Lidarr's folders.");
  const a = await lid.addArtist(creds(), mbid, { qualityProfileId, metadataProfileId, rootFolder, monitor: o.monitor === "pick" ? "none" : o.monitor, albums: pick ? o.albums : [], search: o.search && !pick }); // chosen albums are searched for below, once
  list = null;
  if (pick) await later({ lidarrId: a.id, albums: o.albums, search: o.search, at: Date.now() });
  return a;
}

/* Lidarr lists a new artist's albums a little after adding them, so chosen albums are kept and ticked once they show up. */
async function later(p: Pending) {
  data.pending.push(p); save();
  if (!(await settle(p).catch(() => false))) for (const ms of [8_000, 25_000, 60_000, 180_000]) setTimeout(() => void settle(p).catch(() => {}), ms).unref();
}
async function settle(p: Pending): Promise<boolean> {
  if (!data.pending.includes(p)) return true;
  const drop = () => { data.pending = data.pending.filter((x) => x !== p); save(); };
  if (!data.lidarr || Date.now() - p.at > 24 * 60 * 60_000) { drop(); return true; }
  const found = (await lid.albums(creds(), p.lidarrId)).filter((a) => p.albums.includes(a.mbid));
  const todo = found.filter((a) => a.state !== "downloaded").map((a) => a.id);
  if (todo.length) {
    await lid.setAlbumsMonitored(creds(), todo, true);
    if (p.search) await lid.command(creds(), { name: "AlbumSearch", albumIds: todo });
  }
  const got = new Set(found.map((a) => a.mbid));
  p.albums = p.albums.filter((m) => !got.has(m));
  if (p.albums.length) save(); else drop();
  return !p.albums.length;
}
setInterval(() => { for (const p of [...data.pending]) void settle(p).catch(() => {}); }, 10 * 60_000).unref();

/* -------------------------------------------------------------- routes */

const Monitor = z.enum(["all", "future", "latest", "first", "missing", "pick", "none"]);
const Form = z.object({ url: z.string().trim().max(500).optional(), apiKey: z.string().trim().max(200).optional() });
const Id = z.number().int().positive();
const Mbid = z.string().refine(mb.isMbid, "Not a MusicBrainz id.");

/** Address and key from the form. The saved key is only ever used with the saved address. */
function formCreds(b: z.infer<typeof Form>): lid.Creds {
  const saved = data.lidarr, url = b.url ? lid.lidarrBase(b.url) : saved?.url;
  const apiKey = b.apiKey || (saved && url === saved.url ? saved.apiKey : undefined);
  if (!url) throw new Stop("Enter Lidarr's address.");
  if (!apiKey) throw new Stop(saved ? "Enter the API key for the new address." : "Enter Lidarr's API key.");
  return { url, apiKey };
}

function state(p: Person): GetState {
  const d = data.lidarr, allowed = !!d && (p.admin || d.everyone);
  if (!d || !allowed) return { admin: p.admin, connected: !!d, allowed, settings: null };
  const { apiKey: _key, url, version, ...rest } = d;
  return { admin: p.admin, connected: true, allowed, settings: p.admin ? { url, version, ...rest } : rest };
}

interface Call { p: Person; q: URLSearchParams; id: number; key: string; body: <T>(s: z.ZodType<T>) => Promise<T> }
type Need = "admin" | "requester";
const routes: [string, RegExp, Need | null, (c: Call) => Promise<unknown>][] = [
  ["GET", /^\/state$/, null, async (c) => state(c.p)],

  ["POST", /^\/lidarr\/test$/, "admin", async (c) => lid.status(formCreds(await c.body(Form)))],
  ["PUT", /^\/lidarr$/, "admin", async (c) => {
    const b = await c.body(Form.extend({ qualityProfileId: Id.optional(), metadataProfileId: Id.optional(), rootFolder: z.string().min(1).max(500).optional(), monitor: Monitor.exclude(["pick"]).optional(), searchOnAdd: z.boolean().optional(), everyone: z.boolean().optional() }));
    const cr = formCreds(b), old = data.lidarr;
    const moved = !old || old.url !== cr.url;
    const version = moved || b.apiKey ? (await lid.status(cr)).version : old.version;
    const o = moved ? await lid.options(cr) : null; // a first connection takes Lidarr's first profiles and folder, so requests work straight away
    const { url: _u, apiKey: _k, ...choices } = b;
    data.lidarr = {
      monitor: "all", searchOnAdd: true, everyone: false, ...old,
      ...(o ? { qualityProfileId: o.qualityProfiles[0]?.id ?? null, metadataProfileId: o.metadataProfiles[0]?.id ?? null, rootFolder: o.rootFolders[0]?.path ?? null } : {}),
      ...choices, ...cr, version,
    } as typeof data.lidarr;
    if (moved) data.pending = [];
    list = null; save();
    return state(c.p);
  }],
  ["DELETE", /^\/lidarr$/, "admin", async (c) => { data.lidarr = null; data.pending = []; list = null; save(); return state(c.p); }],

  ["GET", /^\/lidarr\/options$/, "requester", async () => lid.options(creds())],
  ["GET", /^\/lidarr\/artists$/, "requester", async () => artists()],
  ["GET", /^\/requests$/, "requester", async (): Promise<Requests> => { const [queue, w] = await Promise.all([lid.queue(creds()), lid.wanted(creds())]); return { queue, wanted: w.items, wantedTotal: w.total }; }],

  ["GET", /^\/search$/, "requester", async (c) => { const q = (c.q.get("q") ?? "").trim(); return q ? dz.search(q, "all", 20) : { artists: [], albums: [], tracks: [] }; }],
  ["GET", /^\/discover$/, "requester", async () => { const [a, r, p] = await Promise.all([dz.chartAlbums(), dz.releases().catch(() => []), dz.chartArtists()]); return { albums: a, releases: r, artists: p }; }],
  ["GET", /^\/find-artist$/, "requester", async (c) => { const name = (c.q.get("name") ?? "").trim(); return name ? dz.findArtist(name) : null; }],
  ["GET", /^\/artist\/(\d+)$/, "requester", async (c) => { const [artist, top, albums, related] = await Promise.all([dz.artistDetails(c.id), dz.artistTop(c.id), dz.artistAlbums(c.id), dz.related(c.id).catch(() => [])]); return { artist, top, albums, related }; }],
  ["GET", /^\/artist\/(\d+)\/related$/, "requester", async (c) => dz.related(c.id)],
  ["GET", /^\/artist\/(\d+)\/albums$/, "requester", async (c) => dz.artistAlbums(c.id)],
  ["GET", /^\/artist\/(\d+)\/lidarr$/, "requester", async (c): Promise<ArtistInLidarr> => {
    const name = (await dz.artistDetails(c.id)).name;
    const [mbid, all] = await Promise.all([resolve(c.id, name), artists(c.q.has("fresh"))]);
    const same = all.filter((a) => normName(a.name) === normName(name));
    const entry = all.find((a) => a.mbid === mbid) ?? (!mbid && same.length === 1 ? same[0] : null);
    return { mbid: mbid ?? entry?.mbid ?? null, entry, albums: entry ? await lid.albums(creds(), entry.id) : null, settling: !!entry && data.pending.some((x) => x.lidarrId === entry.id) };
  }],
  ["GET", /^\/album\/(\d+)$/, "requester", async (c) => dz.albumDetails(c.id)],
  ["GET", /^\/release-groups\/([0-9a-f-]{36})$/, "requester", async (c) => mb.releaseGroups(c.key)],

  ["POST", /^\/artists$/, "requester", async (c) => {
    const b = await c.body(z.object({ mbid: Mbid, monitor: Monitor, albums: z.array(Mbid).max(500).default([]), search: z.boolean(), qualityProfileId: Id.optional(), metadataProfileId: Id.optional(), rootFolder: z.string().min(1).max(500).optional() }));
    if (b.monitor === "pick" && !b.albums.length) throw new Stop("Choose at least one album.");
    return add(b.mbid, b);
  }],
  ["POST", /^\/request-album$/, "requester", async (c) => {
    const b = await c.body(z.object({ albumId: Id }));
    const al = await dz.albumDetails(b.albumId);
    if (!al.artistId) throw new Stop("This album has no artist to look up.");
    if (/^(v\.? ?a\.?|various( artists)?)$/i.test(al.artistName)) throw new Stop("Lidarr can't fetch compilations by various artists.");
    const mbid = await resolve(al.artistId, al.artistName);
    if (!mbid) throw new Stop(`Couldn't find ${al.artistName || "this artist"} on MusicBrainz, which Lidarr needs.`);
    const have = (await artists(true)).find((a) => a.mbid === mbid);
    if (have) {
      const hit = findTitle(await lid.albums(creds(), have.id), al.title, al.type);
      if (!hit) throw new Stop("Lidarr doesn't list this release for the artist. Its metadata profile may leave out this kind.");
      if (hit.state === "downloaded") throw new Stop("Lidarr already has this one. Scan Navidrome if it isn't in your library yet.");
      await lid.setAlbumsMonitored(creds(), [hit.id], true);
      await lid.command(creds(), { name: "AlbumSearch", albumIds: [hit.id] });
      return { ok: true };
    }
    const g = findTitle(await mb.releaseGroups(mbid), al.title, al.type);
    if (!g) throw new Stop("Couldn't match this release on MusicBrainz. Open the artist and choose albums there.");
    await add(mbid, { monitor: "pick", albums: [g.mbid], search: true });
    return { ok: true };
  }],
  ["POST", /^\/lidarr\/artists\/(\d+)\/albums$/, "requester", async (c) => {
    const b = await c.body(z.object({ albumIds: z.array(Id).min(1).max(500), monitored: z.boolean(), search: z.boolean() }));
    const own = new Set((await lid.albums(creds(), c.id)).map((a) => a.id));
    if (b.albumIds.some((x) => !own.has(x))) throw new Stop("Those albums aren't this artist's.");
    await lid.setAlbumsMonitored(creds(), b.albumIds, b.monitored);
    if (b.monitored && b.search) await lid.command(creds(), { name: "AlbumSearch", albumIds: b.albumIds });
    list = null; return { ok: true };
  }],
  ["POST", /^\/lidarr\/artists\/(\d+)\/search$/, "requester", async (c) => { await lid.command(creds(), { name: "ArtistSearch", artistId: c.id }); return { ok: true }; }],
  ["POST", /^\/lidarr\/artists\/(\d+)\/monitor$/, "admin", async (c) => { const b = await c.body(z.object({ monitored: z.boolean() })); await lid.setArtistMonitored(creds(), c.id, b.monitored); list = null; return { ok: true }; }],
  ["DELETE", /^\/lidarr\/artists\/(\d+)$/, "admin", async (c) => { await lid.deleteArtist(creds(), c.id); data.pending = data.pending.filter((p) => p.lidarrId !== c.id); save(); list = null; return { ok: true }; }],
];

/* ---------------------------------------------------------------- http */

async function readBody(req: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const b of req) { size += b.length; if (size > 64 * 1024) throw new Stop("Too much at once.", 413); parts.push(b as Buffer); }
  try { return JSON.parse(Buffer.concat(parts).toString("utf8") || "{}"); } catch { throw new Stop("That request wasn't readable."); }
}
const header = (req: IncomingMessage, k: string) => { const v = req.headers[k]; try { return typeof v === "string" ? decodeURIComponent(v) : ""; } catch { return ""; } };

async function handle(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" }); res.end(JSON.stringify(body)); };
  try {
    const u = new URL(req.url ?? "/", "http://x"), path = u.pathname.replace(/^\/api/, "");
    if (path === "/healthz") return send(200, { ok: true });
    const may = (p: Person, need: Need | null) => {
      if (need === "admin" && !p.admin) throw new Stop("Only a Navidrome admin can do that.", 403);
      if (need === "requester" && !state(p).allowed) throw new Stop(data.lidarr ? "Requests are only open to admins." : "Lidarr isn't connected.", 403);
    };
    // an <audio> element can't send headers, so previews sign in through the address, like Navidrome's streams
    const pv = req.method === "GET" && /^\/preview\/(\d+)$/.exec(path);
    if (pv) {
      may(await whoIs(u.searchParams.get("u") ?? "", u.searchParams.get("t") ?? "", u.searchParams.get("s") ?? ""), "requester");
      const to = await dz.preview(Number(pv[1]));
      if (!to) throw new Stop("There's no preview of this song.", 404);
      res.writeHead(302, { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" });
      return res.end();
    }
    const p = await whoIs(header(req, "x-nd-user"), header(req, "x-nd-token"), header(req, "x-nd-salt"));
    for (const [method, re, need, run] of routes) {
      const m = method === req.method && re.exec(path);
      if (!m) continue;
      may(p, need);
      return send(200, await run({ p, q: u.searchParams, id: Number(m[1]), key: m[1] ?? "", body: async (s) => s.parse(await readBody(req)) }) ?? null);
    }
    throw new Stop("Not found.", 404);
  } catch (e) {
    if (res.headersSent) return void res.end();
    if (e instanceof z.ZodError) return send(400, { error: "Something in that request wasn't right." });
    if (e instanceof Stop || e instanceof lid.LidarrError || e instanceof dz.CatalogueError || e instanceof mb.MusicBrainzError) return send(e.status, { error: e.message });
    console.error("[audium]", e);
    send(500, { error: "Something went wrong." });
  }
}

const port = Number(process.env.PORT || 8090);
createServer((q, s) => void handle(q, s)).listen(port, process.env.HOST || "0.0.0.0", () => console.log(`Audium's request server is on :${port}`));
process.on("SIGTERM", () => process.exit(0));
