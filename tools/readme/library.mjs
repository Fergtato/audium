// Fills DIR (already holding render.mjs's pictures) with quiet tagged MP3s for the demo library. Needs ffmpeg.
import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { LIBRARY, LYRICS } from "./demo.mjs";
const run = promisify(execFile), DIR = process.argv[2], jobs = [];
LIBRARY.forEach((a, n) => a.albums.forEach((x) => x.songs.forEach((title, i) => {
  const file = `${DIR}/${a.name}/${x.title}/${String(i + 1).padStart(2, "0")} ${title.replace(/[/?]/g, "")}`, secs = 168 + ((n * 37 + i * 53 + x.year) % 131);
  if (LYRICS[title]) writeFileSync(`${file}.lrc`, LYRICS[title].map((l, k) => { const t = 14 + k * 7; return `[0${(t / 60) | 0}:${String(t % 60).padStart(2, "0")}.00]${l}`; }).join("\n"));
  const tags = { title, artist: a.name, album_artist: a.name, album: x.title, genre: a.genre, date: x.year, track: i + 1 };
  jobs.push(["-v", "error", "-y", "-f", "lavfi", "-i", `sine=${200 + i * 30}:d=${secs}`, "-af", "volume=0.02", "-b:a", "32k", ...Object.entries(tags).flatMap(([k, v]) => ["-metadata", `${k}=${v}`]), `${file}.mp3`]);
})));
await Promise.all(Array.from({ length: 12 }, async () => { for (let j; (j = jobs.pop()); ) await run("ffmpeg", j); }));
