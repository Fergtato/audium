// The made-up music in the README's pictures: artists, albums, songs and their sleeves. Nothing here is a real release.
const rnd = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const N = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const bg = (c) => `<rect width="600" height="600" fill="${c}"/>`;
const text = (x, y, size, fill, s, o = "") => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${o}>${s}</text>`;
const G = 'font-family="Geist Variable"', M = 'font-family="Geist Mono Variable"', P = 'font-family="Pixelify Sans Variable"', W = 'font-family="Saira Variable"';

/* Each takes [background, ink, second, third] and draws a 600 × 600 sleeve. */
const ART = {
  tide: ([a, b, c, d], t) => bg(a) + `<circle cx="410" cy="215" r="118" fill="${d}"/>` + N(9, (i) => { const y = 270 + i * 40, h = 34 - i * 2; return `<path d="M-20 ${y} Q80 ${y - h} 180 ${y} T380 ${y} T580 ${y} T780 ${y} V640 H-20Z" transform="translate(${-i * 37 % 200} 0)" fill="${i % 2 ? b : c}" opacity="${0.55 + i * 0.05}"/>`; }) + text(40, 78, 44, d, t, `${G} font-weight="600" letter-spacing="-1.5"`),
  blinds: ([a, b, c, d], t) => bg(a) + N(14, (i) => `<rect x="0" y="${i * 40}" width="600" height="${4 + i * 2.3}" fill="${b}"/>`) + `<circle cx="300" cy="300" r="180" fill="${c}"/>` + `<clipPath id="disc"><circle cx="300" cy="300" r="180"/></clipPath><g clip-path="url(#disc)">` + N(15, (i) => `<rect y="${i * 40}" width="600" height="${36 - i * 2.2}" fill="#000" opacity=".2"/>`) + "</g>" ,
  arcs: ([a, b, c, d]) => bg(a) + [[0, 0, b, c], [300, 0, d, b], [0, 300, c, d], [300, 300, b, a]].map(([x, y, p, q], k) => `<svg x="${x}" y="${y}" width="300" height="300">` + N(5, (i) => `<circle cx="${k % 3 ? 300 : 0}" cy="${k < 2 ? 300 : 0}" r="${300 - i * 60}" fill="${i % 2 ? q : p}"/>`) + "</svg>").join(""),
  pixel: ([a, b, c, d], t) => { const r = rnd(77); return bg(a) + N(144, (i) => { const x = i % 12, y = (i / 12) | 0, v = r() + (Math.abs(x - 5.5) + Math.abs(y - 5)) / 12; return v < 0.86 ? `<rect x="${x * 50}" y="${y * 50}" width="50" height="50" fill="${v < 0.45 ? d : v < 0.66 ? c : b}"/>` : ""; }) + `<rect x="0" y="500" width="600" height="100" fill="${a}"/>` + text(30, 568, 58, d, t, `${P} font-weight="500"`); },
  big: ([a, b, c], t) => { const w = t.split(" "), size = Math.min(250, 880 / Math.max(...w.map((x) => x.length))); return bg(a) + `<rect y="430" width="600" height="170" fill="${c}"/>` + w.map((x, i) => text(26, 40 + (i + 0.72) * size * 0.95, size, b, x, `${G} font-weight="800" letter-spacing="${-size * 0.06}"`)).join(""); },
  sun: ([a, b, c, d]) => bg(a) + N(36, (i) => `<path d="M300 330 L${300 + 700 * Math.cos((i * Math.PI) / 18)} ${330 + 700 * Math.sin((i * Math.PI) / 18)} L${300 + 700 * Math.cos(((i + 0.5) * Math.PI) / 18)} ${330 + 700 * Math.sin(((i + 0.5) * Math.PI) / 18)}Z" fill="${b}"/>`) + `<circle cx="300" cy="330" r="170" fill="${c}"/><circle cx="300" cy="330" r="118" fill="${d}"/><rect y="430" width="600" height="170" fill="${a}"/><path d="M0 430 L130 350 L240 420 L390 310 L600 440 V470 H0Z" fill="${a}"/>`,
  wires: ([a, b, c, d], t) => bg(a) + N(26, (i) => `<path d="M${-40 + i * 26} -10 C${i * 12} 200 ${620 - i * 14} 340 ${i * 25} 620" stroke="${[b, c, d][i % 3]}" stroke-width="${3 + (i % 4) * 2}" fill="none"/>`) + `<rect x="36" y="36" width="${t.length * 21 + 32}" height="54" fill="${a}"/>` + text(50, 74, 34, b, t, `${W} font-weight="600"`),
  room: ([a, b, c, d]) => bg(a) + `<path d="M0 0 L190 130 V430 L0 600Z" fill="${b}"/><path d="M600 0 L410 130 V430 L600 600Z" fill="${c}"/><path d="M0 600 L190 430 H410 L600 600Z" fill="${d}"/><rect x="255" y="215" width="92" height="215" fill="${b}"/><path d="M255 430 H347 L420 600 H170Z" fill="${a}" opacity=".85"/>`,
  dots: ([a, b, c]) => bg(a) + N(196, (i) => { const x = 22 + (i % 14) * 43, y = 22 + ((i / 14) | 0) * 43, r = 3 + 18 * Math.exp(-((x - 340) ** 2 + (y - 260) ** 2) / 36000); return `<circle cx="${x}" cy="${y}" r="${r}" fill="${r > 11 ? c : b}"/>`; }),
  leaf: ([a, b, c, d]) => bg(a) + N(4, (i) => `<g transform="translate(${90 + i * 140} 620)"><path d="M0 0 V-${430 + (i % 2) * 90}" stroke="${b}" stroke-width="8"/>` + N(7, (k) => `<path d="M0 ${-60 - k * 56} q${k % 2 ? 82 : -82} -14 ${k % 2 ? 92 : -92} -86 q${k % 2 ? -78 : 78} 6 ${k % 2 ? -92 : 92} 86Z" fill="${[b, c, d][(k + i) % 3]}"/>`) + "</g>"),
  bars: ([a, b, c, d]) => { const r = rnd(9); return bg(a) + N(20, (i) => { const h = 90 + r() * 400; return `<rect x="${i * 30}" y="${300 - h / 2}" width="21" height="${h}" rx="10" fill="${[b, b, c, d][(r() * 4) | 0]}"/>`; }); },
  moon: ([a, b, c, d], t) => { const r = rnd(5); return bg(a) + N(70, () => `<circle cx="${r() * 600}" cy="${r() * 420}" r="${1 + r() * 2.4}" fill="${d}"/>`) + `<circle cx="300" cy="250" r="150" fill="${c}"/><circle cx="352" cy="222" r="140" fill="${a}"/><path d="M0 600 V440 L90 400 L170 455 L280 380 L390 460 L480 410 L600 470 V600Z" fill="${b}"/>` + text(300, 560, 34, d, t, `${G} text-anchor="middle" font-weight="500"`); },
  fold: ([a, b, c, d]) => bg(a) + N(6, (i) => `<path d="M${i * 100} 0 h100 L${i * 100 + 50} 300 L${i * 100 + 100} 600 h-100 L${i * 100 + 50 - 50} 300Z" fill="${[b, c, d, a, c, b][i]}"/><path d="M${i * 100} 0 L${i * 100 + 50} 300 L${i * 100} 600Z" fill="#000" opacity=".22"/>`),
  door: ([a, b, c, d], t) => bg(a) + N(6, (i) => `<rect x="${60 + i * 42}" y="${60 + i * 34}" width="${480 - i * 84}" height="${600 - i * 34}" fill="${[b, c, d, a, b, c][i]}"/>`) + text(560, 40, 26, d, t, `${M} text-anchor="end"`),
};
export const PALETTES = {
  sea: ["#0f3d4c", "#17586b", "#0b2a38", "#f4d9a0"], rust: ["#e9dcc4", "#c8472b", "#22333b", "#22333b"], candy: ["#f7b4c4", "#e4384a", "#2b4acb", "#ffd84d"], arcade: ["#1a1030", "#4b2a8c", "#e0409a", "#ffe45e"],
  ink: ["#f1ede2", "#15151a", "#f05a28", "#15151a"], dawn: ["#2a1a40", "#46265f", "#ff7a59", "#ffd9a0"], volt: ["#101418", "#d7ff3e", "#5b6cff", "#f2f2f2"], clay: ["#d9b08c", "#a24936", "#d36135", "#3e2723"], ice: ["#dfeaf2", "#7f9fb8", "#e5484d", "#1c2f45"],
  moss: ["#eee6cf", "#2f5233", "#7a9e4b", "#d98e2b"], plum: ["#2b1233", "#f3a6c8", "#8e4fc4", "#ffcf56"], night: ["#0e1533", "#060a1c", "#f5e6b8", "#dfe6ff"], teal: ["#f3f0e6", "#0f766e", "#f2a03d", "#c2372e"], grey: ["#c9cbc6", "#8d918b", "#e6e7e2", "#2d2f2c"], lime: ["#254d32", "#c3e991", "#79b473", "#f6f4d2"],
  sky: ["#7cc4e8", "#fdf6e3", "#f26b5b", "#1d3557"], wine: ["#5c1a2b", "#f0c9a8", "#c0392b", "#f7ede2"], cobalt: ["#1b2fb5", "#f4f1e8", "#ff6b4a", "#f4f1e8"],
};
export const sleeve = (a) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">${ART[a.art](PALETTES[a.pal], a.title)}</svg>`;

/** A posterised head and shoulders, for artist pictures. */
export const portrait = (a) => {
  const [b, i, c, d] = PALETTES[a.pal], r = rnd(a.name.length * 7919 + a.name.charCodeAt(0) * 31), x = 285 + r() * 30, hair = a.name.length % 4;
  const top = { 0: `<circle cx="${x}" cy="205" r="138" fill="${i}"/>`, 1: `<path d="M${x - 118} 420 V235 a118 128 0 0 1 236 0 V420Z" fill="${i}"/>`, 2: `<path d="M${x - 104} 240 q-8 -140 104 -140 q128 0 104 150 q-40 -60 -104 -62 q-60 0 -104 52Z" fill="${i}"/>`, 3: `<rect x="${x - 150}" y="172" width="300" height="24" rx="12" fill="${i}"/><path d="M${x - 92} 180 q0 -92 92 -92 t92 92Z" fill="${i}"/>` }[hair];
  const face = `<ellipse cx="${x}" cy="265" rx="88" ry="112" fill="${c}"/><path d="M${x} 153 a88 112 0 0 1 0 224Z" fill="#000" opacity=".2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">${bg(b)}<circle cx="${430 - r() * 260}" cy="${200 + r() * 80}" r="215" fill="${d}" opacity=".5"/>${hair < 2 ? top + face : face + top}<rect x="${x - 40}" y="350" width="80" height="90" fill="${c}"/><path d="M60 620 q20 -200 ${x - 100} -210 q40 50 ${(300 - x) * 2 + 80} 0 q220 10 240 210Z" fill="${i}"/></svg>`;
};

const songs = (s) => s.split(", ");
const album = (title, year, art, pal, list) => ({ title, year, art, pal, songs: songs(list) });
/** What's in the demo library. */
export const LIBRARY = [
  { name: "Marlowe Tide", genre: "Dream pop", pal: "sea", albums: [album("Saltwater Rooms", 2023, "tide", "sea", "Saltwater Rooms, Harbour Mouth, Eleven Fathoms, Driftglass, The Lamp Room, Slack Water, Kelp Song, Leave the Tide On, Far Shore"), album("Low Sun, Long Road", 2019, "sun", "dawn", "Low Sun, Verge, Long Road, Heat Shimmer, Motel Pool, Roadside Choir, Last Exit West, Dust Hymn")] },
  { name: "Juno Vance", genre: "Electronic", pal: "arcade", albums: [album("Continue?", 2024, "pixel", "arcade", "Insert Coin, Second Player, Sprite Garden, Boss Room, Save Point, Ghost Data, Continue?, High Score"), album("Live Wire", 2021, "wires", "volt", "Live Wire, Earth Loop, Patch Bay, Hot Swap, Ground Hum, Red Lead, Blue Lead, Cut the Power")] },
  { name: "The Paper Lanterns", genre: "Indie rock", pal: "rust", albums: [album("Loud House", 2022, "big", "ink", "Loud House, Upstairs Neighbour, Spare Key, Kitchen Light, Landlord, Thin Walls, Moving Day, Deposit"), album("Venetian", 2018, "blinds", "rust", "Venetian, Half Shut, Orange Room, Pull Cord, Afternoon Stripes, Dust Motes, Sill, Closed for Summer")] },
  { name: "Odette Marsh", genre: "Folk", pal: "moss", albums: [album("Hedgerow", 2020, "leaf", "moss", "Hedgerow, Blackthorn, Sloe Gin, Wren, Gate and Stile, Field Margin, Rookery, October Lane"), album("Night Bus Home", 2024, "moon", "night", "Night Bus Home, Top Deck, Window Seat, Request Stop, Depot, Moon Over Terminal, Walk the Rest")] },
  { name: "Cass Okoro", genre: "Soul", pal: "plum", albums: [album("Four Rooms", 2021, "arcs", "candy", "Four Rooms, Honey Slow, Say It Plain, Velvet Rope, Two Sugars, Stay for the Chorus, Sunday Best, Encore")] },
  { name: "Halden Quartet", genre: "Jazz", pal: "teal", albums: [album("Folded Time", 2016, "fold", "teal", "Folded Time, Five in Seven, Blue Crease, Paper Crane, Halden Street, Ballad for a Bent Note, Out Chorus"), album("Corridor", 2012, "door", "clay", "Corridor, Side Door, Porter, Echo and Reply, Low Ceiling, Fire Exit, Last Room on the Left")] },
  { name: "Nils Aster", genre: "Ambient", pal: "ice", albums: [album("Halftone", 2022, "dots", "ice", "Halftone, Grain, Soft Focus, Overprint, Registration, Bleed, White Space"), album("Empty Gallery", 2017, "room", "grey", "Empty Gallery, Skylight, Plinth, Guard's Chair, Closing Time, Polished Floor")] },
  { name: "Vera Lumen", genre: "Electronic", pal: "volt", albums: [album("Waveform", 2023, "bars", "plum", "Waveform, Peak Hour, Clip, Release, Sidechain, Threshold, Attack, Decay, Tail")] },
];
/** What the demo "Get music" pages offer. */
export const CATALOGUE = [
  { name: "Isla Ferro", pal: "wine", albums: [album("Cherry Static", 2026, "blinds", "wine", "Cherry Static, Lipstick Radio, Red Room, Slow Fuse, Velvet Noise, Matchbook, Curtain Call"), album("Glass Season", 2024, "dots", "cobalt", "Glass Season"), album("Overture", 2022, "arcs", "teal", "Overture"), album("First Light", 2020, "sun", "wine", "First Light")] },
  { name: "Northbound", pal: "sky", albums: [album("Sleeper Train", 2026, "door", "sky", "Sleeper Train"), album("Platform Nine", 2023, "bars", "cobalt", "Platform Nine")] },
  { name: "Kite Season", pal: "lime", albums: [album("Tall Grass", 2026, "leaf", "lime", "Tall Grass")] },
  { name: "Ada Quill", pal: "cobalt", albums: [album("Wide Awake", 2026, "big", "cobalt", "Wide Awake"), album("Marginalia", 2021, "fold", "sky", "Marginalia")] },
  { name: "Sol Bravo", pal: "candy", albums: [album("Mercado", 2025, "arcs", "sky", "Mercado")] },
  { name: "Tundra", pal: "ice", albums: [album("Whiteout", 2025, "tide", "ice", "Whiteout")] },
  { name: "Mono Hotel", pal: "grey", albums: [album("Room Service", 2025, "room", "dawn", "Room Service")] },
  { name: "Pilot Light", pal: "dawn", albums: [album("Slow Burn", 2025, "moon", "wine", "Slow Burn")] },
  { name: "Copper Wives", pal: "clay", albums: [album("Verdigris", 2026, "wires", "lime", "Verdigris")] },
];
export const LYRICS = { "Saltwater Rooms": ["We left the windows open for the sea", "It came in slowly, one room at a time", "The hallway filled with everything you said", "And I could float on every other line", "Saltwater rooms", "The tide knows where we sleep", "Saltwater rooms", "It only takes what we don't keep", "There's sand between the pages of your book", "A lamp still burning underneath the blue", "I hold my breath and take another look", "The furniture is drifting back to you"] };
