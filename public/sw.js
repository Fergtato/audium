// Lets the installed app open offline (https only). Audio never goes through here.
const SHELL = "audium-shell-1", ART = "audium-art-1", MAX_ART = 1200;
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/", "/boot.js", "/favicon.svg"]))); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== ART).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then((x) => { if (x.ok) { const y = x.clone(); caches.open(SHELL).then((c) => c.put("/", y)); } return x; }).catch(() => caches.match("/")));
  } else if (u.pathname.startsWith("/assets/") || u.pathname === "/boot.js") {
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((x) => { if (x.ok) { const y = x.clone(); caches.open(SHELL).then((c) => c.put(r, y)); } return x; })));
  } else if (u.pathname.startsWith("/rest/getCoverArt")) {
    e.respondWith(caches.open(ART).then((c) => c.match(r).then((hit) => hit || fetch(r).then((x) => {
      if (x.ok && (x.headers.get("content-type") || "").startsWith("image/")) c.put(r, x.clone()).then(() => c.keys()).then((ks) => ks.length > MAX_ART && Promise.all(ks.slice(0, 100).map((k) => c.delete(k))));
      return x;
    }))));
  }
});
