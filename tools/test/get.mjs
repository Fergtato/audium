// Getting new music, in a browser: needs a throwaway Navidrome holding Radiohead's OK Computer, and fake-lidarr.mjs. Same settings as e2e.mjs, plus LIDARR=<address>.
import { createRequire } from "node:module";
const pw = createRequire(import.meta.url)(process.env.PW ?? "playwright");
const BASE = process.env.BASE, OUT = process.env.OUT ?? ".", ENGINE = process.env.ENGINE ?? "webkit", LIDARR = process.env.LIDARR ?? "http://audium-lidarr:8686";
const b = await pw[ENGINE].launch();
let fails = 0;
const ok = (n, v, x = "") => { if (!v) fails++; console.log(`${v ? "ok  " : "FAIL"} ${n} ${x}`); };
const { defaultBrowserType, ...iphone } = pw.devices["iPhone 15 Pro"]; void defaultBrowserType;
const wide = async (p) => p.evaluate(() => { const w = innerWidth, out = document.documentElement.scrollWidth > w ? ["page"] : []; for (const e of document.querySelectorAll(".mu-root *, .cx-modal *")) { const r = e.getBoundingClientRect(); if (r.width && r.right > w + 1 && !e.closest(".au-shelf,.au-tabs,.mu-chips,[class*=wash],.au-clip,.mu-sub,.mu-card__title")) out.push(`${e.className || e.tagName}`); } for (const e of document.querySelectorAll("input:not([type=radio]):not([type=checkbox]),select")) if (e.getBoundingClientRect().width && parseFloat(getComputedStyle(e).fontSize) < 16) out.push("small field"); return out.slice(0, 5); });
const steps = async (p, tag) => {
  const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && !/coverartarchive|archive\.org|404|ERR_|Failed to load resource/.test(m.text()) && errs.push(m.text()));
  const press = (l) => (tag === "phone" ? l.tap() : l.click()), shot = (n) => p.screenshot({ path: `${OUT}/get-${tag}-${n}.png` });
  const fits = async (n) => { if (tag === "phone") { const w = await wide(p); ok(`${n} fits`, !w.length, JSON.stringify(w)); } await shot(n); };
  await p.goto(BASE); await p.fill("input[name=username]", "admin"); await p.fill("input[name=password]", process.env.ND_PASS ?? "audium-test"); await p.click("button[type=submit]"); await p.waitForSelector(".mu-hero__title");
  if (tag === "phone") {
    ok("nothing about requests until connected", !(await p.getByRole("button", { name: "Get music" }).count()));
    await p.goto(`${BASE}/settings`); await p.waitForSelector("input[name=lidarr-url]");
    await p.fill("input[name=lidarr-url]", LIDARR); await p.fill("input[name=lidarr-key]", "test-key"); await press(p.getByRole("button", { name: "Connect", exact: true }));
    await p.waitForSelector("text=You can request music now"); ok("connects in settings", true);
    await p.getByText("Lidarr's address").scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await fits("settings");
    await p.goto(BASE); await press(p.getByRole("button", { name: "Get music" })); 
  } else await p.goto(`${BASE}/get`);
  await p.waitForSelector(".au-get__btn", { timeout: 20000 }); await p.waitForTimeout(1500); await fits("discover");
  await p.goto(`${BASE}/search?q=radiohead`); await p.waitForSelector("text=Albums you don't have", { timeout: 20000 }); await p.waitForTimeout(1500);
  ok("your own copy isn't offered", !(await p.getByRole("button", { name: "Request OK Computer by Radiohead", exact: true }).count())); await fits("search");
  await p.goto(`${BASE}/artist/${await p.evaluate(() => document.querySelector(".au-top, .mu-card--artist a").getAttribute("href").split("/").pop())}`);
  await p.waitForSelector(".au-missing .au-card", { timeout: 20000 }); ok("artist page shows what's missing", true); await p.locator(".au-missing").scrollIntoViewIfNeeded(); await p.waitForTimeout(700); await fits("missing");
  await press(p.getByRole("button", { name: "Everything by Radiohead" })); await p.waitForSelector(".au-preview", { timeout: 20000 });
  await p.waitForTimeout(3500); await fits("artist");
  if (tag === "phone") {
    await press(p.locator(".au-preview").first()); await p.waitForTimeout(3500);
    ok("preview plays", (await p.getByText("Playing a 30 second preview").count()) === 1); await press(p.locator(".au-preview").first()); await p.waitForTimeout(300); ok("preview stops", !(await p.getByText("30 second preview").count()));
    await press(p.getByRole("button", { name: "Add artist" })); await p.waitForTimeout(700); await fits("add");
    await press(p.locator("label.mu-radio", { hasText: "Tick the albums" })); await p.waitForSelector(".mu-pick__item", { timeout: 25000 }); await p.waitForTimeout(800);
    await press(p.locator(".mu-pick__item").filter({ has: p.getByText("In Rainbows", { exact: true }) })); await fits("choose");
    await press(p.getByRole("button", { name: "Add with 1 album" })); await p.waitForSelector(".mu-artist >> text=Choose albums", { timeout: 40000 }); ok("artist added", true);
    await p.waitForTimeout(16000); const card = p.locator(".au-card", { hasText: "In Rainbows" }).first(); ok("chosen album shows as requested", /Requested/.test(await card.innerText()), JSON.stringify(await card.innerText()));
    await press(p.getByRole("button", { name: "Request Amnesiac by Radiohead", exact: true })); await p.waitForSelector("text=Requested Amnesiac", { timeout: 20000 }); ok("one tap request", true); await shot("requested");
    await press(p.getByRole("button", { name: "Choose albums" })); await p.waitForTimeout(900); ok("album list ticks what's wanted", (await p.locator(".mu-pick__item.is-on").count()) === 2, String(await p.locator(".mu-pick__item.is-on").count())); await press(p.getByRole("button", { name: "Cancel" })); await p.waitForTimeout(500);
    await press(p.locator(".au-card__hit", { hasText: "The Bends" }).first()); await p.waitForSelector("text=Request album", { timeout: 20000 }); await p.waitForTimeout(1200); await fits("album");
    // the preview gives way to your own music and back
    await press(p.locator(".au-preview").nth(1)); await p.waitForTimeout(3000);
  }
  await p.goto(`${BASE}/requests`); await p.waitForSelector(".mu-queue__item", { timeout: 20000 }); await p.waitForTimeout(800); ok("requests list", (await p.locator(".au-wanted").count()) === 1, String(await p.locator(".au-wanted").count())); await fits("requests");
  if (tag === "phone") { await press(p.locator(".ph-bar__btn", { hasText: "Library" })); await p.waitForTimeout(900); ok("library links to it", await p.locator(".au-pick", { hasText: "Get music" }).count()); await fits("library"); }
  ok(`no errors (${tag})`, !errs.length, errs.slice(0, 4).join(" | "));
};
await steps(await (await b.newContext({ ...iphone })).newPage(), "phone");
await steps(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), "desk");
await b.close(); console.log(fails ? `${fails} failed` : "all passed"); process.exit(fails ? 1 : 0);
