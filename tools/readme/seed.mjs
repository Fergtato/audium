// Gives the demo account likes, playlists and a listening history. BASE=<Audium> ND_PASS=<password>. Only for a throwaway Navidrome.
const BASE = process.env.BASE, day = 864e5;
const s = await (await fetch(`${BASE}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password: process.env.ND_PASS ?? "audium-test" }) })).json();
const call = async (m, q = []) => (await (await fetch(`${BASE}/rest/${m}.view?${new URLSearchParams([["u", "admin"], ["t", s.subsonicToken], ["s", s.subsonicSalt], ["v", "1.16.1"], ["c", "demo"], ["f", "json"], ...q])}`)).json())["subsonic-response"];
const songs = (await call("search3", [["query", ""], ["songCount", "500"], ["albumCount", "0"], ["artistCount", "0"]])).searchResult3.song;
const by = (t) => songs.find((x) => x.title === t), rank = ["Marlowe Tide", "Juno Vance", "Cass Okoro", "The Paper Lanterns", "Odette Marsh", "Vera Lumen", "Halden Quartet", "Nils Aster"];
let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
const plays = [];
for (const x of songs) { const w = Math.max(0, 9 - rank.indexOf(x.artist) - x.track * 0.55 + rnd() * 4 - (x.year < 2019 ? 4 : 0)); for (let i = 0; i < w; i++) plays.push([x.id, Date.now() - day * (1 + rnd() * 24)]); }
// the last things heard, newest first: they lead the home page
["Night Bus Home", "Continue?", "Four Rooms", "Waveform", "Loud House", "Hedgerow", "Halftone", "Saltwater Rooms"].reverse().forEach((t, i) => plays.push([by(t).id, Date.now() - 36e5 * (9 - i)]));
plays.sort((a, b) => a[1] - b[1]);
for (const [id, t] of plays) await call("scrobble", [["id", id], ["time", String(Math.round(t))], ["submission", "true"]]);
for (const t of ["Saltwater Rooms", "Honey Slow", "Night Bus Home", "Sprite Garden", "Waveform", "Kitchen Light", "Driftglass", "Two Sugars", "Peak Hour", "Blackthorn"]) await call("star", [["id", by(t).id]]);
const list = (name, ts) => call("createPlaylist", [["name", name], ...ts.map((t) => ["songId", by(t).id])]);
await list("Slow Sunday", ["Honey Slow", "Hedgerow", "Paper Crane", "Soft Focus", "Window Seat", "Driftglass", "Two Sugars", "Skylight"]);
await list("Late train", ["Night Bus Home", "Continue?", "Peak Hour", "Eleven Fathoms", "Half Shut", "Ghost Data", "Top Deck", "Hot Swap"]);
await list("Kitchen, loud", ["Loud House", "Live Wire", "Say It Plain", "Insert Coin", "Clip", "Spare Key", "Red Lead"]);
console.log(songs.length, "songs,", plays.length, "plays");
