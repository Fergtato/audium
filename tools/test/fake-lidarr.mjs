// A stand-in Lidarr for tests: enough of its v1 API to add artists, monitor albums and "download". Album lists are MusicBrainz's.
// Like the real one, it lists a new artist's albums a few seconds after adding them. KEY=<api key> PORT=8686 node tools/test/fake-lidarr.mjs
import { createServer } from "node:http";
const KEY = process.env.KEY ?? "test-key", artists = new Map(), albums = new Map(), log = [];
let ids = 0;
const mb = async (p) => { for (let i = 0; ; i++) { const r = await fetch(`https://musicbrainz.org/ws/2${p}`, { headers: { "user-agent": "Audium-tests/1.0 ( https://github.com/Fergtato/audium )" } }); if (r.ok || i > 6) return r.json(); await new Promise((d) => setTimeout(d, 1500)); } }; // it allows one request a second
const stats = (l) => ({ trackFileCount: l.reduce((n, a) => n + a.files, 0), trackCount: l.filter((a) => a.monitored).length * 10, totalTrackCount: l.length * 10, sizeOnDisk: l.reduce((n, a) => n + a.files, 0) * 3e7, albumCount: l.length });
const of = (id) => [...albums.values()].filter((a) => a.artistId === id);
const showArtist = (a) => ({ ...a, statistics: stats(of(a.id)) });
const showAlbum = (a) => ({ ...a, artist: artists.get(a.artistId), statistics: { trackFileCount: a.files, trackCount: a.monitored ? 10 : 0, totalTrackCount: 10, sizeOnDisk: a.files * 3e7 } });
createServer(async (req, res) => {
  const send = (s, b) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
  const u = new URL(req.url, "http://x"), p = u.pathname.replace("/api/v1", "");
  if (p === "/_log") return send(200, log);
  if (req.headers["x-api-key"] !== KEY) return send(401, {});
  let body = ""; for await (const c of req) body += c; const b = body ? JSON.parse(body) : null;
  if (req.method !== "GET") log.push([req.method, p, p === "/artist" ? { monitored: b.monitored, addOptions: b.addOptions, rootFolderPath: b.rootFolderPath, qualityProfileId: b.qualityProfileId } : b]);
  const one = /^\/artist\/(\d+)$/.exec(p);
  if (p === "/system/status") return send(200, { appName: "Lidarr", version: "3.0.0-test" });
  if (p === "/qualityprofile") return send(200, [{ id: 1, name: "Any" }, { id: 2, name: "Lossless" }]);
  if (p === "/metadataprofile") return send(200, [{ id: 1, name: "Standard" }]);
  if (p === "/rootfolder") return send(200, [{ path: "/music", freeSpace: 1e12 }]);
  if (p === "/artist/lookup") { const m = /^lidarr:(.+)$/.exec(u.searchParams.get("term")); if (!m) return send(200, []); const a = await mb(`/artist/${m[1]}?fmt=json`); return send(200, [{ foreignArtistId: a.id, artistName: a.name, images: [] }]); }
  if (p === "/artist" && req.method === "GET") return send(200, [...artists.values()].map(showArtist));
  if (p === "/artist") {
    const a = { id: ++ids, foreignArtistId: b.foreignArtistId, artistName: b.artistName, monitored: true, status: "continuing", images: [] };
    artists.set(a.id, a);
    setTimeout(async () => { const g = await mb(`/release-group?artist=${a.foreignArtistId}&type=album|ep|single&limit=100&fmt=json`); for (const x of g["release-groups"]) { const id = ++ids; albums.set(id, { id, artistId: a.id, foreignAlbumId: x.id, title: x.title, albumType: x["primary-type"], secondaryTypes: x["secondary-types"], releaseDate: `${x["first-release-date"]}T00:00:00Z`, images: [], monitored: b.addOptions.monitor === "all", files: 0 }); } }, 4000);
    return send(201, showArtist(a));
  }
  if (one) { const a = artists.get(+one[1]); if (!a) return send(404, {}); if (req.method === "DELETE") { artists.delete(a.id); for (const x of of(a.id)) albums.delete(x.id); return send(200, {}); } if (req.method === "PUT") a.monitored = b.monitored; return send(200, showArtist(a)); }
  if (p === "/album") return send(200, of(+u.searchParams.get("artistId")).map(showAlbum));
  if (p === "/album/monitor") { for (const id of b.albumIds) albums.get(id).monitored = b.monitored; return send(202, {}); }
  if (p === "/command") return send(201, {});
  if (p === "/wanted/missing") { const l = [...albums.values()].filter((a) => a.monitored && !a.files); return send(200, { totalRecords: l.length, records: l.slice(0, 60).map(showAlbum) }); }
  if (p === "/queue") return send(200, { records: [...albums.values()].filter((a) => a.monitored).slice(0, 1).map((a) => ({ id: a.id, size: 4e8, sizeleft: 1e8, timeleft: "00:02:10", trackedDownloadState: "downloading", artist: artists.get(a.artistId), album: a })) });
  send(404, {});
}).listen(Number(process.env.PORT ?? 8686), "0.0.0.0", () => console.log("fake Lidarr"));
