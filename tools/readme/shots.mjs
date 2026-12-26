// Takes the README's screenshots of the real app on the demo library. The answers about new music (/api) are made up here, so nothing reaches Deezer or Lidarr.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { CATALOGUE, LIBRARY } from "./demo.mjs";
const pw = createRequire(import.meta.url)(process.env.PW ?? "playwright"), { BASE, OUT, ART } = process.env;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), pic = (...p) => `https://demo.invalid/${p.map(encodeURIComponent).join("/")}`;
const month = ["-03-06", "-09-18", "-05-22", "-11-04"];
const ARTISTS = [...CATALOGUE, ...LIBRARY].map((a, i) => ({ ...a, id: i + 1 }));
const sum = (a) => ({ id: a.id, name: a.name, picture: pic(a.name, "artist.jpg"), fans: 90000 - a.id * 1000, albums: a.albums.length, pictureXl: pic(a.name, "artist.jpg"), link: "https://demo.invalid" });
const alb = (a) => a.albums.map((x, k) => ({ id: a.id * 100 + k, title: x.title, cover: pic(a.name, x.title, "cover.jpg"), coverXl: pic(a.name, x.title, "cover.jpg"), artistId: a.id, artistName: a.name, releaseDate: `${x.year}${month[k]}`, type: "album", explicit: false }));
const all = ARTISTS.flatMap(alb), isla = ARTISTS[0];
const track = (t, i, x) => ({ id: x.id * 100 + i, title: t, duration: 171 + ((i * 47) % 90), position: i + 1, disc: 1, explicit: false, hasPreview: true, artistId: x.artistId, artistName: x.artistName, albumId: x.id, albumTitle: x.title, cover: x.cover });
const top = isla.albums[0].songs.slice(0, 5).map((t, i) => track(t, i, all[0]));
/** What Lidarr is doing; the recording moves it along. */
const now = { queue: [], wanted: [] };
const item = (i, progress, timeLeft) => ({ id: all[i].id, artistName: all[i].artistName, albumTitle: all[i].title, status: "downloading", progress, size: 4.12e8 - i * 2.3e7, timeLeft, error: null });
const want = (i) => ({ id: all[i].id, artistName: all[i].artistName, title: all[i].title, releaseDate: all[i].releaseDate, cover: all[i].cover });
const at = (t) => all.findIndex((x) => x.title === t);
function answer(path, q) {
  if (path === "/state") return { admin: true, connected: true, allowed: true, settings: { url: "http://lidarr:8686", version: "3.0", qualityProfileId: 1, metadataProfileId: 1, rootFolder: "/music", monitor: "all", searchOnAdd: true, everyone: false } };
  if (path === "/discover") return { releases: ["Cherry Static", "Sleeper Train", "Tall Grass", "Wide Awake", "Verdigris"].map((t) => all[at(t)]), albums: ["Mercado", "Whiteout", "Room Service", "Slow Burn", "Platform Nine", "Glass Season"].map((t) => all[at(t)]), artists: ARTISTS.slice(0, 9).map(sum) };
  if (path === "/find-artist") { const a = ARTISTS.find((x) => x.name === q.get("name")); return a?.name === "Marlowe Tide" ? sum(a) : null; }
  if (path === "/requests") return { ...now, wantedTotal: now.wanted.length };
  if (path === "/request-album") return { ok: true };
  if (path === "/search") return { artists: [], albums: [], tracks: [] };
  const [, , id, sub] = path.split("/"), a = ARTISTS[id - 1];
  if (sub === "related") return [3, 7, 1, 5, 6, 8, 2].map((k) => sum(ARTISTS[(k + Number(id)) % 9]));
  if (sub === "albums") return alb(a);
  if (sub === "lidarr") return { mbid: null, entry: null, albums: null, settling: false };
  if (path.startsWith("/artist/")) return { artist: sum(a), top, albums: alb(a), related: ARTISTS.slice(1, 8).map(sum) };
  return { ...all.find((x) => x.id === Number(id)), label: "", genres: ["Pop"], tracks: top, duration: 1500, link: "" };
}
async function open(engine, o, theme) {
  const c = await engine.newContext({ timezoneId: process.env.ZONE, locale: "en-GB", serviceWorkers: "block", ...o }), p = await c.newPage();
  await p.route("https://demo.invalid/**", (r) => r.fulfill({ contentType: "image/jpeg", body: readFileSync(ART + decodeURIComponent(new URL(r.request().url()).pathname)) }));
  await p.route("**/api/**", (r) => { const u = new URL(r.request().url()); if (u.pathname.includes("/preview/")) return r.abort(); return r.fulfill({ json: answer(u.pathname.slice(4), u.searchParams) }); });
  // room for the iPhone's home indicator, which only a real one reports
  if (o.isMobile) await p.route("**/*.css", async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace(/env\(safe-area-inset-bottom[^)]*\)/g, "30px") }); });
  if (theme) await p.addInitScript((t) => localStorage.setItem("audium.prefs", JSON.stringify({ theme: { themeId: t } })), theme);
  await p.goto(BASE); await p.fill("input[name=username]", "admin"); await p.fill("input[name=password]", process.env.ND_PASS ?? "audium-test"); await p.click("button[type=submit]"); await p.waitForSelector(".mu-hero__title"); await wait(1800);
  p.go = async (to) => { await p.evaluate((x) => { history.pushState(null, "", x); dispatchEvent(new PopStateEvent("popstate")); }, to); await wait(1500); };
  p.shot = async (n) => { await p.evaluate(() => document.activeElement?.blur()); await p.mouse.move(o.isMobile ? 200 : 700, o.isMobile ? 40 : 5); await wait(250); await p.screenshot({ path: `${OUT}/${n}.png` }); };
  return p;
}
const albumId = (p, title) => p.evaluate(async (t) => { const s = JSON.parse(localStorage.getItem("audium.session")); const r = await (await fetch(`/rest/search3.view?${new URLSearchParams({ u: s.user, t: s.token, s: s.salt, v: "1.16.1", c: "demo", f: "json", query: t, songCount: 0, artistCount: 0 })}`)).json(); return r["subsonic-response"].searchResult3.album[0].id; }, title);
const only = (process.env.ONLY ?? "phone,request,desk,themes").split(",");

const phone = pw.devices["iPhone 15 Pro"], tall = { userAgent: phone.userAgent, viewport: { width: 393, height: 793 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
if (only.includes("phone") || only.includes("request")) {
  const wk = await pw.webkit.launch();
  // Navidrome draws playlist covers after they're first asked for, with a placeholder until then
  const warm = await open(wk, tall); await wait(5000); await warm.context().close();
  if (only.includes("phone")) {
    const p = await open(wk, tall);
    await p.go(`/album/${await albumId(p, "Saltwater Rooms")}`);
    await p.locator(".mu-album .cx-btn--primary").first().tap(); await wait(3500); await p.shot("album");
    await p.locator(".au-mini__open").tap(); await wait(900);
    const s = await p.locator(".au-full .au-slider").boundingBox(); await p.mouse.click(s.x + s.width * 0.31, s.y + s.height / 2); await wait(1800); await p.shot("player");
    await p.locator(".au-full").getByRole("button", { name: "Lyrics" }).tap(); await wait(1800); await p.shot("lyrics");
    await p.locator(".au-full").getByRole("button", { name: "Queue" }).tap(); await wait(900); await p.shot("queue");
    await p.locator(".au-full").getByRole("button", { name: "Close the player" }).tap(); await wait(700);
    await p.go("/"); await p.shot("home"); await p.go("/stats"); await p.shot("stats");
    now.queue = [item(0, 0.64, "00:01:20"), item(at("Tall Grass"), 0.22, "00:04:05")]; now.wanted = ["Wide Awake", "Whiteout", "Mercado", "Slow Burn"].map((t) => want(at(t)));
    await p.go("/requests"); await p.shot("requests"); await p.go("/get"); await p.shot("get"); await p.go("/get/artist/1"); await p.shot("get-artist");
    await p.context().close();
  }
  if (only.includes("request")) {
    // the recording: ask for an album, watch it arrive
    Object.assign(now, { queue: [], wanted: ["Tall Grass", "Wide Awake", "Whiteout", "Mercado", "Slow Burn"].map((t) => want(at(t))) });
    const p = await open(wk, { ...tall, deviceScaleFactor: 2 }); let n = 0; const f = () => p.shot(`rec-${String(n++).padStart(2, "0")}`);
    await p.go("/get"); await f(); await p.locator(".au-card__hit", { hasText: "Cherry Static" }).first().tap(); await wait(1800); await f();
    await p.getByRole("button", { name: "Request album" }).tap(); await wait(600); await f(); await wait(3500);
    for (const x of [0.04, 0.19, 0.37, 0.58, 0.81, 0.97]) { now.queue = [item(0, x, `00:0${Math.ceil((1 - x) * 3)}:${10 + Math.round((1 - x) * 40)}`)]; await p.go(x < 0.05 ? "/requests" : "/"); if (x >= 0.05) await p.go("/requests"); await p.getByRole("button", { name: /refresh/i }).first().tap().catch(() => {}); await wait(700); await f(); }
    await p.evaluate(() => { const l = document.querySelector(".mu-queue__item"); if (!l) throw new Error("no download shown"); });
    await p.context().close();
  }
  await wk.close();
}
if (only.includes("desk") || only.includes("themes")) {
  const ch = await pw.chromium.launch(), wide = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
  now.queue = [item(0, 0.64, "00:01:20")];
  if (only.includes("desk")) {
    const p = await open(ch, wide);
    await p.go(`/album/${await albumId(p, "Saltwater Rooms")}`); await p.locator(".mu-album .cx-btn--primary").first().click(); await wait(1500); await p.mouse.move(700, 5);
    const s = await p.locator(".au-bar .au-slider").first().boundingBox(); await p.mouse.click(s.x + s.width * 0.31, s.y + s.height / 2); await wait(600); await p.mouse.move(700, 5); await p.shot("desk-album");
    await p.go("/"); await p.shot("desk-home"); await p.keyboard.press("l"); await wait(1500); await p.shot("desk-home-lyrics"); await p.keyboard.press("l"); await p.go("/get"); await p.shot("desk-get");
    await p.context().close();
  }
  if (only.includes("themes")) for (const t of ["paper", "nord-polar", "rose-pine-dawn", "phosphor-green", "blueprint", "gruvbox-dark", "dracula", "bevel-light"]) {
    const p = await open(ch, { ...wide, deviceScaleFactor: 1.5 }, t);
    await p.go(`/album/${await albumId(p, "Saltwater Rooms")}`); await p.locator(".mu-album .cx-btn--primary").first().click(); await wait(1500); await p.mouse.move(700, 5); await p.go("/"); await p.shot(`theme-${t}`); await p.context().close();
  }
  await ch.close();
}
