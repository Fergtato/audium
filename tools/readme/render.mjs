// Draws the demo sleeves and artist pictures: OUT/<artist>/{artist.jpg,<album>/cover.jpg}. Runs in the Playwright container; see make.sh.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { CATALOGUE, LIBRARY, portrait, sleeve } from "./demo.mjs";
import { FONTS } from "./fonts.mjs";
const pw = createRequire(import.meta.url)(process.env.PW ?? "playwright"), OUT = process.env.OUT;
const b = await pw.chromium.launch(), p = await b.newPage({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 1.5 });
const draw = async (svg, file) => {
  writeFileSync("/tmp/a.html", `${FONTS}<style>body{margin:0}svg{display:block}</style>${svg}`);
  await p.goto("file:///tmp/a.html"); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: file, quality: 92, type: "jpeg" });
};
for (const a of [...LIBRARY, ...CATALOGUE]) {
  mkdirSync(`${OUT}/${a.name}`, { recursive: true });
  await draw(portrait(a), `${OUT}/${a.name}/artist.jpg`);
  for (const x of a.albums) { mkdirSync(`${OUT}/${a.name}/${x.title}`, { recursive: true }); await draw(sleeve(x), `${OUT}/${a.name}/${x.title}/cover.jpg`); }
}
await b.close();
