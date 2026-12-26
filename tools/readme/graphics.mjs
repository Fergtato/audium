// Puts the README's pictures together from the sleeves (ART) and screenshots (RAW). Runs in the Playwright container; see make.sh.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { FONTS } from "./fonts.mjs";
const pw = createRequire(import.meta.url)(process.env.PW ?? "playwright"), { ART, RAW, OUT, TMP } = process.env;
const b = await pw.chromium.launch();
const cover = (a, x) => `file://${ART}/${encodeURIComponent(a)}/${encodeURIComponent(x).replace(/'/g, "%27")}/cover.jpg`, raw = (n) => `file://${RAW}/${n}.png`;
async function draw(name, w, h, body, { scale = 2, type = "png" } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  writeFileSync(`${TMP}/g.html`, `${FONTS}<style>*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;overflow:hidden;font-family:"Geist Variable";color:#ededea;position:relative}img{display:block}${CSS}</style>${body}`);
  await p.goto(`file://${TMP}/g.html`); await p.evaluate(() => document.fonts.ready); await p.waitForLoadState("networkidle");
  const buf = await p.screenshot({ path: `${TMP}/${name}.${type}`, omitBackground: true, type: type === "jpg" ? "jpeg" : "png", ...(type === "jpg" ? { quality: 86 } : {}) });
  await p.close(); return buf;
}
const CSS = `
.ph{position:absolute;width:300px;border-radius:50px;padding:9px;background:linear-gradient(145deg,#5b5d63,#1d1e21 22%,#141517 78%,#4a4c52);box-shadow:0 34px 60px -18px rgba(0,0,0,.55)}
.ph>div{border-radius:42px;overflow:hidden;background:#0a0a0b;position:relative}
.ph .st{height:42px;display:flex;align-items:center;justify-content:space-between;padding:6px 26px 0 32px;font-size:12.5px;font-weight:600;position:relative}
.ph .st i{position:absolute;left:50%;top:10px;width:84px;height:24px;margin-left:-42px;border-radius:12px;background:#000}
.ph img{width:100%}.ph .hm{position:absolute;bottom:6px;left:50%;width:100px;height:4px;margin-left:-50px;border-radius:2px;background:#ededea}
.win{position:absolute;border-radius:14px;overflow:hidden;border:1px solid #34353a;background:#0a0a0b;box-shadow:0 40px 80px -24px rgba(0,0,0,.6)}.win img{width:100%}`;
const battery = `<svg width="42" height="12" viewBox="0 0 42 12" fill="#ededea"><rect y="7" width="3" height="5" rx="1"/><rect x="4.5" y="4.5" width="3" height="7.5" rx="1"/><rect x="9" y="2" width="3" height="10" rx="1"/><rect x="18.5" y=".5" width="20" height="11" rx="3.5" fill="none" stroke="#ededea" opacity=".5"/><rect x="20.5" y="2.5" width="14" height="7" rx="2"/><rect x="40" y="4" width="1.5" height="4" rx=".75" opacity=".5"/></svg>`;
export const phone = (shot, style = "") => `<div class="ph" style="${style}"><div><div class="st"><span>9:41</span><i></i>${battery}</div><img src="${raw(shot)}"><span class="hm"></span></div></div>`;

/* 1. The banner: the logo's level bars, built from sleeves, and the accent block as the record you don't have yet. */
{
  const W = 1280, H = 600, w = 160, gap = 28, x0 = 700, floor = 640;
  const cols = [[1.54, [["Cass Okoro", "Four Rooms"], ["Odette Marsh", "Hedgerow"]]], [2.46, [["Marlowe Tide", "Saltwater Rooms"], ["Juno Vance", "Continue?"], ["The Paper Lanterns", "Loud House"]]], [1, [["Marlowe Tide", "Low Sun, Long Road"]]]];
  const uri = (buf, t) => `data:image/${t};base64,${buf.toString("base64")}`;
  const base = await draw("hero-base", W, H, `<div style="position:absolute;inset:0;background:#0a0a0b"></div>
    <div style="position:absolute;left:72px;top:176px;font-size:148px;font-weight:600;letter-spacing:-8px;line-height:1">Audium</div>
    <div style="position:absolute;left:80px;top:350px;width:520px;font-size:32px;line-height:1.3;letter-spacing:-.6px;color:#b9b9b4">A music player for the library you own. Runs on Navidrome, made for the iPhone first.</div>`, { type: "jpg" });
  let out = "";
  for (const [i, [h, sleeves]] of cols.entries()) {
    const tall = Math.round(h * w) + 40;
    const img = await draw(`hero-${i}`, w, tall, `<div style="position:absolute;inset:0;background:#0a0a0b"></div>${sleeves.map(([a, t], k) => `<img src="${cover(a, t)}" width="${w}" style="position:absolute;top:${k * w}px">`).join("")}`, { type: "jpg" });
    out += `<g class="up" style="animation-delay:${0.1 + i * 0.13}s"><image href="${uri(img, "jpeg")}" x="${x0 + i * (w + gap)}" y="${floor - tall}" width="${w}" height="${tall}" clip-path="url(#c${i})"/><clipPath id="c${i}"><rect x="${x0 + i * (w + gap)}" y="${floor - tall}" width="${w}" height="${tall + 40}" rx="14"/></clipPath></g>`;
  }
  const mx = x0 + 2 * (w + gap), mh = Math.round(1.54 * w), my = floor - 40 - w - 62 - mh;
  out += `<g class="down"><rect x="${mx}" y="${my}" width="${w}" height="${mh}" rx="14" fill="#2fd9b4"/><path d="M${mx + w / 2} ${my + mh / 2 - 26}v52M${mx + w / 2 - 26} ${my + mh / 2}h52" stroke="#06231d" stroke-width="9" stroke-linecap="round"/></g>`;
  writeFileSync(`${OUT}/hero.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><title>Audium: a music player for the library you own</title><style>.up{animation:up .9s cubic-bezier(.16,1,.3,1) backwards}.down{animation:down 1s cubic-bezier(.3,1.35,.5,1) .85s backwards}@keyframes up{from{transform:translateY(480px)}}@keyframes down{from{transform:translateY(-420px)}}@media(prefers-reduced-motion:reduce){.up,.down{animation:none}}</style><clipPath id="card"><rect width="${W}" height="${H}" rx="24"/></clipPath><g clip-path="url(#card)"><image href="${uri(base, "jpeg")}" width="${W}" height="${H}"/>${out}</g></svg>`);
}

/* 2. Phones, standing at different heights like the logo's bars */
await draw("phones", 1300, 850, [["home", 84], ["player", 20], ["lyrics", 124], ["stats", 56]].map(([s, y], i) => phone(s, `left:${12 + i * 325}px;top:${y}px`)).join(""), { scale: 1.6 });

/* 3. The computer, with the same song in hand */
await draw("desktop", 1300, 830, `<div class="win" style="left:20px;top:16px;width:1180px"><img src="${raw("desk-home")}"></div>${phone("album", "zoom:.86;left:1160px;top:276px")}`, { scale: 1.6 });

/* 4. One screen, eight themes */
{
  const T = ["dracula", "paper", "phosphor-green", "rose-pine-dawn", "blueprint", "bevel-light", "gruvbox-dark", "nord-polar"], W = 1300, H = 700, step = (W + 150) / T.length, lean = 150;
  await draw("themes", W, H, `<div style="position:absolute;inset:0;border-radius:18px;overflow:hidden">${T.map((t, i) => { const l = i * step - lean, r = l + step + 1; return `<img src="${raw(`theme-${t}`)}" style="position:absolute;left:0;top:0;width:${W}px;clip-path:polygon(${l + lean}px 0,${r + lean}px 0,${r}px ${H}px,${l}px ${H}px)">`; }).join("")}</div>`, { scale: 1.6 });
}

/* 5. Asking for an album: frames for the animation */
for (let i = 0; i < 9; i++) await draw(`rec-${i}`, 324, 700, phone(`rec-0${i}`, "left:12px;top:8px;box-shadow:none"), { scale: 2 });

/* 6. How it fits together */
{
  const box = (x, y, w, h, title, sub, hot) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${hot ? "#ededea" : "#161719"}" stroke="${hot ? "#ededea" : "#303237"}" stroke-width="1.5"/><text x="${x + 24}" y="${y + (sub ? 44 : h / 2 + 8)}" font-size="25" font-weight="600" letter-spacing="-.5" fill="${hot ? "#0a0a0b" : "#ededea"}">${title}</text>${(sub ?? []).map((s, i) => `<text x="${x + 24}" y="${y + 74 + i * 25}" font-size="17.5" fill="${hot ? "#4a4a47" : "#a3a39e"}">${s}</text>`).join("")}`;
  const line = (d, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="3" marker-end="url(#${c === "#2fd9b4" ? "m" : "w"})"/>`, tag = (x, y, s, c, a = "middle") => `<text x="${x}" y="${y}" font-size="17.5" fill="${c}" text-anchor="${a}">${s}</text>`;
  const mk = (id, c) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${c}"/></marker>`, wh = "#ededea", mi = "#2fd9b4";
  await draw("how", 1280, 560, `<svg width="1280" height="560" font-family="Geist Variable"><defs>${mk("w", wh)}${mk("m", mi)}</defs><rect width="1280" height="560" rx="24" fill="#0a0a0b"/>
    ${line("M284 262H384", wh)}${line("M676 214H700Q724 214 724 190V152Q724 128 748 128H812", wh)}${line("M676 322H700Q724 322 724 346V394Q724 418 748 418H812", mi)}
    ${line("M1026 341V205", mi)}${line("M532 352V440", mi)}
    ${box(48, 200, 236, 124, "Your devices", ["iPhone, iPad,", "computer"])}${box(392, 172, 284, 180, "Audium", ["The app on your screen.", "Passes listening straight", "to Navidrome and checks", "every request"], true)}
    ${box(820, 56, 412, 142, "Navidrome", ["Streams your files. Keeps accounts, likes,", "playlists, ratings and play counts"])}${box(820, 348, 412, 142, "Lidarr", ["Finds and downloads what you asked for,", "into the folder Navidrome reads"])}
    ${box(392, 448, 284, 72, "Deezer, MusicBrainz")}
    ${tag(738, 110, "Listen", wh)}${tag(738, 452, "Request", mi)}${tag(1046, 279, "New music arrives", mi, "start")}${tag(514, 404, "Search, previews", mi, "end")}</svg>`);
}
await b.close();
