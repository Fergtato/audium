// End-to-end check against a throwaway Navidrome. Never point it at a real account: it likes, rates and makes playlists.
// PW=<path to playwright> BASE=http://... ENGINE=chromium|webkit OUT=<dir> node tools/test/e2e.mjs
import { createRequire } from "node:module";
const pw = createRequire(import.meta.url)(process.env.PW ?? "playwright");
const BASE = process.env.BASE ?? "http://127.0.0.1:4600", OUT = process.env.OUT ?? ".", ENGINE = process.env.ENGINE ?? "chromium";
const U = process.env.ND_USER ?? "admin", P = process.env.ND_PASS ?? "audium-test";
const b = await pw[ENGINE].launch(ENGINE === "chromium" ? { args: ["--autoplay-policy=user-gesture-required"], executablePath: process.env.CHROME } : {});
const RUN = Date.now() % 100000;
let fails = 0;
const ok = (n, v, x = "") => { if (!v) fails++; console.log(`${v ? "ok  " : "FAIL"} ${n} ${x}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(o) {
  const c = await b.newContext(o);
  const p = await c.newPage();
  p.errs = [];
  p.on("pageerror", (e) => p.errs.push(String(e)));
  p.on("console", (m) => m.type() === "error" && p.errs.push(m.text()));
  await p.goto(BASE);
  await p.fill("input[name=username]", U); await p.fill("input[name=password]", P);
  await p.click("button[type=submit]");
  await p.waitForSelector(".mu-hero__title");
  return p;
}
const phoneUA = pw.devices["iPhone 15 Pro"];
const { defaultBrowserType, ...iphone } = phoneUA; void defaultBrowserType;
const shot = (p, n) => p.screenshot({ path: `${OUT}/${ENGINE}-${n}.png` });
const nowTitle = (p) => p.locator(".au-mini__text strong, .au-bar__text strong").first().innerText();
const small = (p) => p.evaluate(() => {
  const out = []; const w = innerWidth;
  if (document.documentElement.scrollWidth > w) out.push("page overflows");
  for (const e of document.querySelectorAll(".mu-root *, .au-full *")) { const r = e.getBoundingClientRect(); if (r.width && r.right > w + 1 && !e.closest(".au-shelf,.au-tabs,.mu-hero__wash,.au-full__wash,.au-washbox,.au-track__swipe") && getComputedStyle(e).position !== "absolute" && !e.closest(".au-clip,.mu-sub")) out.push(`${e.className || e.tagName} ${Math.round(r.right)}`); }
  for (const e of document.querySelectorAll("input,select,textarea")) if (parseFloat(getComputedStyle(e).fontSize) < 16) out.push("small field");
  return out.slice(0, 5);
});

/* phone */
{
  const p = await open({ ...iphone });
  await wait(1500); await shot(p, "home");
  ok("home has mixes", await p.locator("text=Made for you").count());
  ok("home fits", !(await small(p)).length, JSON.stringify(await small(p)));
  await p.locator(".au-hero .cx-btn--primary").tap();
  await p.waitForSelector(".au-mini"); await wait(2500);
  const playing = async () => p.getByRole("button", { name: "Pause" }).count();
  ok("album plays", await playing(), await nowTitle(p));
  const scale = async () => p.locator(".au-mini__bar > span").evaluate((e) => e.style.transform);
  const s1 = await scale(); await wait(1500); ok("time moves", s1 !== (await scale()), `${s1} ${await scale()}`);
  ok("lock screen metadata", await p.evaluate(() => navigator.mediaSession?.metadata?.title ?? null), await p.evaluate(() => navigator.mediaSession?.metadata?.artwork?.[0]?.src?.slice(0, 40)));
  await p.locator(".au-mini__open").tap(); await wait(700); await shot(p, "player");
  ok("player fits", !(await small(p)).length, JSON.stringify(await small(p)));
  const t0 = await p.locator(".au-full h1").innerText();
  await p.locator(".au-full").getByRole("button", { name: "Next", exact: true }).tap(); await wait(1500);
  const t1 = await p.locator(".au-full h1").innerText();
  ok("next", t0 !== t1, `${t0} -> ${t1}`); ok("still playing", await playing());
  // near the end: does it move on by itself?
  const box = await p.locator(".au-full .au-slider").boundingBox();
  await p.mouse.click(box.x + box.width * 0.94, box.y + box.height / 2); await wait(900);
  ok("seek", /^-0:0[0-9]/.test(await p.locator(".au-full .au-scrub > span").last().innerText()), await p.locator(".au-full .au-scrub > span").last().innerText());
  await wait(5500);
  const t2 = await p.locator(".au-full h1").innerText();
  ok("moves on by itself", t2 !== t1, `${t1} -> ${t2}`); ok("and keeps playing", await playing());
  await p.locator(".au-full").getByRole("button", { name: "Previous" }).tap(); await wait(500); // starts the song again
  await p.locator(".au-full").getByRole("button", { name: "Previous" }).tap(); await wait(1800); // to song 2, which has lyrics
  await p.locator(".au-full").getByRole("button", { name: "Lyrics" }).tap(); await wait(1500); await shot(p, "lyrics");
  ok("synced lyrics", await p.locator(".au-lyrics .is-on").count());
  await p.locator(".au-full").getByRole("button", { name: "Queue" }).tap(); await wait(600); await shot(p, "queue");
  const rows = () => p.locator(".au-queue [data-ri] .au-clip").allInnerTexts();
  const r0 = await rows();
  const g = await p.locator(".au-queue [data-ri] .au-grip").first().boundingBox();
  await p.mouse.move(g.x + 10, g.y + 20); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(g.x + 10, g.y + 20 + i * 11); await p.mouse.up(); await wait(400);
  const r1 = await rows(); ok("queue reorders", r0[0] === r1[2] && r0[1] === r1[0], `${r0.slice(0, 3)} -> ${r1.slice(0, 3)}`);
  await p.locator(".au-full__head").getByRole("button", { name: "More" }).tap(); await wait(500); await shot(p, "menu");
  await p.getByRole("menuitem", { name: "Add to playlist" }).tap(); await wait(400);
  await p.fill("[aria-label='New playlist name']", `Road trip ${RUN}`); await shot(p, "add"); await p.getByRole("button", { name: "Create" }).tap(); await wait(800);
  await p.locator(".au-full").getByRole("button", { name: "Close the player" }).tap(); await wait(500);
  ok("player closes", !(await p.locator(".au-full").count()));
  await p.locator(".ph-bar__btn", { hasText: "Library" }).tap(); await wait(900); await shot(p, "library");
  ok("library fits", !(await small(p)).length, JSON.stringify(await small(p)));
  await p.getByText(`Road trip ${RUN}`).first().tap(); await wait(900); await shot(p, "playlist");
  await p.getByRole("button", { name: "Add", exact: true }).first().tap(); await wait(900);
  ok("suggestion added", (await p.locator(".au-track:has(.au-grip), ol.mu-tracks").first().locator(".au-track").count()) === 2);
  await p.getByRole("button", { name: "Back" }).tap(); await wait(500);
  for (const t of ["Albums", "Artists", "Songs"]) { await p.locator(".au-tabs .mu-chip", { hasText: t }).tap(); await wait(700); await shot(p, `lib-${t.toLowerCase()}`); ok(`${t} fits`, !(await small(p)).length, JSON.stringify(await small(p))); }
  await p.locator(".au-track .mu-track__title").nth(3).tap(); await wait(1500);
  ok("tap row plays", await p.locator(".au-track.is-current").count());
  await p.locator(".ph-bar__btn", { hasText: "Search" }).tap(); await wait(900); await shot(p, "search");
  await p.fill("input[type=search]", "ha"); await wait(1200); await shot(p, "results");
  ok("search finds", await p.locator(".au-results").count()); ok("results fit", !(await small(p)).length, JSON.stringify(await small(p)));
  await p.locator(".au-top").tap(); await wait(1200); await shot(p, "artist"); ok("artist fits", !(await small(p)).length, JSON.stringify(await small(p)));
  await p.locator(".au-shelf .au-card").first().tap(); await wait(1000); await shot(p, "album"); ok("album fits", !(await small(p)).length, JSON.stringify(await small(p)));
  await p.locator(".au-actions").getByRole("button", { name: "Download" }).tap(); await wait(3500);
  ok("downloads", await p.getByRole("button", { name: "Downloaded" }).count());
  await p.route("**/rest/stream*", (r) => r.abort());
  await p.locator(".au-actions .cx-btn--primary").tap(); await wait(2500);
  const d1 = await scale(); await wait(1000); ok("plays a download with the server gone", (await playing()) && d1 !== (await scale()), await nowTitle(p));
  await p.unroute("**/rest/stream*");
  // converted stream: seeking asks the server to start part way in
  await p.goto(`${BASE}/settings`); await p.locator(".cx-seg").first().getByText("128", { exact: true }).tap(); await wait(300);
  const flac = await p.evaluate(async ([u, w]) => { const r = await (await fetch(`/rest/search3?u=${u}&p=${w}&v=1.16.1&c=test&f=json&query=&songCount=200`)).json(); return r["subsonic-response"].searchResult3.song.find((s) => s.suffix === "flac").albumId; }, [U, P]);
  await p.goto(`${BASE}/album/${flac}`); await p.locator(".au-track .mu-track__title").nth(4).tap(); await wait(2500);
  ok("converted stream plays", await playing());
  await p.locator(".au-mini__open").tap(); await wait(600);
  const sb = await p.locator(".au-full .au-slider").boundingBox(); const at = () => p.locator(".au-full .au-scrub > span").first().innerText();
  await p.mouse.click(sb.x + sb.width * 0.5, sb.y + sb.height / 2); await wait(2500);
  const c1 = await at(), c2 = await p.locator(".au-full .au-scrub > span").last().innerText();
  const sec = (t) => { const [m, x] = t.replace("-", "").split(":"); return +m * 60 + +x; };
  ok("converted stream seeks", sec(c1) > 26 && sec(c1) < 34 && sec(c1) + sec(c2) > 54 && (await playing()), `${c1} ${c2}`);
  for (const r of ["liked", "downloads", "stats", "settings", "radio"]) { await p.goto(`${BASE}/${r}`); await wait(1300); await shot(p, r); ok(`${r} fits`, !(await small(p)).length, JSON.stringify(await small(p))); }
  await p.goto(BASE); await wait(1500);
  ok("queue survives a reload", await p.locator(".au-mini").count());
  await p.locator(".au-mini__play").tap(); await wait(2000); ok("resumes after reload", await playing());
  ok("no errors", !p.errs.length, p.errs.slice(0, 4).join(" | "));
}
/* desktop */
{
  const p = await open({ viewport: { width: 1440, height: 900 } });
  await wait(1500); await p.locator(".au-hero .cx-btn--primary").click(); await wait(2000); await p.keyboard.press("q"); await wait(500); await shot(p, "desk-home");
  await p.goto(`${BASE}/library?tab=songs`); await wait(1500); await shot(p, "desk-songs");
  await p.locator(".au-hero, .au-card, .au-track").first().waitFor();
  await p.goto(`${BASE}/library?tab=albums`); await wait(1000); await p.locator(".au-card__hit").nth(2).click(); await wait(1000); await shot(p, "desk-album");
  await p.locator(".au-bar__art").click(); await p.locator(".au-full").getByRole("button", { name: "Lyrics" }).click(); await wait(900); await shot(p, "desk-player");
  await p.keyboard.press("Escape"); await wait(400); ok("escape closes", !(await p.locator(".au-full").count()));
  await p.goto(`${BASE}/settings`); await wait(1200); await shot(p, "desk-settings");
  ok("no errors (desktop)", !p.errs.length, p.errs.slice(0, 4).join(" | "));
}
await b.close();
console.log(fails ? `${fails} failed` : "all passed"); process.exit(fails ? 1 : 0);
