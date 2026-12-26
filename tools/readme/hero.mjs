// The README banner: the logo's four towers in isometric, their faces made of sleeves, and the
// front one in mint, dropping in last: the record you don't have yet. Used by graphics.mjs.
import { readFileSync, writeFileSync } from "node:fs";

const W = 1280, H = 600, S = 104, GAP = 1.22, CX = 1004, CY = 322, C = 0.866;
const WORD = readFileSync(new URL("../../docs/brand/audium-logo.svg", import.meta.url), "utf8").match(/<path[^>]*d="([^"]+)"/g)[1].match(/d="([^"]+)"/)[1];

// Grid units to banner pixels: x runs to the lower right, y to the lower left, z up.
const pt = (x, y, z) => [CX + (x - y) * C * S, CY + (x + y) * 0.5 * S - z * S];
const poly = (ps) => ps.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
const uri = (buf) => `data:image/jpeg;base64,${buf.toString("base64")}`;

// Towers back to front, as in the logo: [x, y, height, first sleeve].
const TOWERS = [[0, 0, 2.6, 0], [GAP, 0, 1.85, 6], [0, GAP, 1.85, 12]];
const MINT = [GAP, GAP, 1];

/** draw(name, w, h, html, { scale, type }) renders HTML to an image buffer; sleeves are image URLs. */
export async function hero({ draw, sleeves, out, base }) {
  const pick = (i) => sleeves[(i * 5) % sleeves.length]; // spread neighbours through the catalogue
  const strip = (name, h, first) => draw(name, S, Math.ceil(h * S), `<div style="position:absolute;inset:0;background:#0a0a0b"></div>${Array.from({ length: Math.ceil(h) }, (_, k) => `<img src="${pick(first + k)}" width="${S}" style="position:absolute;top:${k * S}px">`).join("")}`, { type: "jpg" });

  let body = "";
  for (const [i, [x, y, h, first]] of TOWERS.entries()) {
    const left = await strip(`hero-l${i}`, h, first), right = await strip(`hero-r${i}`, h, first + 3), top = await strip(`hero-t${i}`, 1, first + 2);
    const [lx, ly] = pt(x, y + 1, h), [bx, by] = pt(x + 1, y + 1, h), [tx, ty] = pt(x, y, h);
    const hh = Math.ceil(h * S);
    body += `<g class="up" style="animation-delay:${(0.1 + i * 0.12).toFixed(2)}s">
<image href="${uri(left)}" width="${S}" height="${hh}" transform="matrix(${C} .5 0 1 ${lx.toFixed(1)} ${ly.toFixed(1)})"/>
<image href="${uri(right)}" width="${S}" height="${hh}" transform="matrix(${C} -.5 0 1 ${bx.toFixed(1)} ${by.toFixed(1)})"/>
<image href="${uri(top)}" width="${S}" height="${S}" transform="matrix(${C} .5 ${-C} .5 ${tx.toFixed(1)} ${ty.toFixed(1)})"/>
${faces(x, y, h, "rgba(0,0,0,.18)", "rgba(0,0,0,.42)", "rgba(255,255,255,.04)")}</g>`;
  }
  const [x, y, h] = MINT, [lx, ly] = pt(x, y + 1, h);
  body += `<g class="down">${faces(x, y, h, "#2fd9b4", "#1fa98b", "#86f0d8")}<path transform="matrix(${C} .5 0 1 ${lx.toFixed(1)} ${ly.toFixed(1)})" d="M${S / 2} ${S / 2 - 22}v44M${S / 2 - 22} ${S / 2}h44" stroke="#06231d" stroke-width="8" stroke-linecap="round"/></g>`;

  const word = `<g class="rise"><path d="${WORD}" fill="#ededea" transform="translate(76 168) scale(.74) translate(-167 -973)"/></g>`;
  writeFileSync(`${out}/hero.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><title>Audium: a music player for the library you own</title><style>.up{animation:up .9s cubic-bezier(.16,1,.3,1) backwards}.down{animation:down 1s cubic-bezier(.3,1.35,.5,1) .85s backwards}.rise{animation:rise .8s cubic-bezier(.16,1,.3,1) backwards}@keyframes up{from{transform:translateY(560px)}}@keyframes down{from{transform:translateY(-660px)}}@keyframes rise{from{opacity:0;transform:translateY(16px)}}@media(prefers-reduced-motion:reduce){.up,.down,.rise{animation:none}}</style><clipPath id="card"><rect width="${W}" height="${H}" rx="24"/></clipPath><g clip-path="url(#card)"><image href="${uri(base)}" width="${W}" height="${H}"/>${body}${word}</g></svg>`);
}

// A tower's three visible faces: shading or fill for each, then dark seams like the logo's gaps.
function faces(x, y, h, left, right, top) {
  const a = pt(x, y, h), b = pt(x + 1, y, h), c = pt(x + 1, y + 1, h), d = pt(x, y + 1, h);
  const c0 = pt(x + 1, y + 1, 0), b0 = pt(x + 1, y, 0), d0 = pt(x, y + 1, 0);
  return `<polygon points="${poly([d, c, c0, d0])}" fill="${left}"/><polygon points="${poly([c, b, b0, c0])}" fill="${right}"/><polygon points="${poly([a, b, c, d])}" fill="${top}"/>
<path d="M${poly([d0, d, a, b, b0])}M${poly([d, c, b])}M${poly([c, c0])}M${poly([d0, c0, b0])}" fill="none" stroke="#0a0a0b" stroke-width="3" stroke-linejoin="round"/>`;
}

/** The flat part of the banner: background and tagline, drawn once as a JPEG. */
export const HERO_BASE = { w: W, h: H, html: `<div style="position:absolute;inset:0;background:#0a0a0b"></div>
<div style="position:absolute;left:80px;top:318px;width:540px;font-size:32px;line-height:1.3;letter-spacing:-.6px;color:#b9b9b4">A music player for the library you own. Runs on Navidrome, made for the iPhone first.</div>` };
