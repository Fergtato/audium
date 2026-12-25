import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LidarrSettings } from "../shared/music";

/* Everything the server keeps: Lidarr's address, key and choices, and albums still to be ticked in Lidarr. One file only this server can read. */
export interface Pending { lidarrId: number; albums: string[]; search: boolean; at: number }
interface Data { lidarr: (LidarrSettings & { apiKey: string }) | null; pending: Pending[] }

const DIR = process.env.DATA_DIR || "/data";
const FILE = join(DIR, "audium.json");

export const data: Data = (() => {
  try { return { lidarr: null, pending: [], ...JSON.parse(readFileSync(FILE, "utf8")) }; } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(`Can't read ${FILE}: ${(e as Error).message}`); // never start empty over a file that's there
    return { lidarr: null, pending: [] };
  }
})();

export function save() {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(`${FILE}.tmp`, FILE);
}
