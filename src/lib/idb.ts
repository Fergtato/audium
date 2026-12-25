/* Two small IndexedDB stores: `kv` (the library index) and `audio` (downloads). */
let db: Promise<IDBDatabase> | null = null;
const open = () =>
  (db ??= new Promise((res, rej) => {
    const r = indexedDB.open("audium", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("audio"); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { db = null; rej(r.error); };
  }));

async function run<T>(store: "kv" | "audio", mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode);
    const r = f(tx.objectStore(store));
    tx.oncomplete = () => res(r.result);
    tx.onerror = tx.onabort = () => rej(tx.error ?? r.error);
  });
}
export const idb = {
  get: <T,>(s: "kv" | "audio", k: string) => run<T | undefined>(s, "readonly", (o) => o.get(k)),
  set: (s: "kv" | "audio", k: string, v: unknown) => run(s, "readwrite", (o) => o.put(v, k)),
  del: (s: "kv" | "audio", k: string) => run(s, "readwrite", (o) => o.delete(k)),
  clear: (s: "kv" | "audio") => run(s, "readwrite", (o) => o.clear()),
};
