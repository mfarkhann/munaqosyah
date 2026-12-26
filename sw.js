// Service worker khusus folder munaqosyah: menyimpan tampilan dan teks supaya bisa dibuka tanpa internet.
// Audio qari tidak disimpan di sini, jadi tetap butuh internet.
const V = "mq-20261226f";
const SHELL = ["./", "index.html", "style.css?v=20261226f", "app.js?v=20261226f", "data.js?v=20261226f", "jadwal.js?v=20261226f", "sync.js?v=20261226f", "firebase-config.js?v=20261226f", "manifest.webmanifest", "icon.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("mq-") && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  const sama = u.origin === location.origin && u.pathname.startsWith(new URL("./", location).pathname);
  const font = u.host === "fonts.googleapis.com" || u.host === "fonts.gstatic.com";
  if (!sama && !font) return;
  // Halaman utama: ambil dari internet dulu supaya versi baru langsung tampil, pakai salinan bila offline.
  if (r.mode === "navigate") {
    e.respondWith(caches.open(V).then(c => fetch(r, { cache: "no-cache" }).then(res => { if (res.ok) c.put("index.html", res.clone()); return res; }).catch(() => c.match("index.html"))));
    return;
  }
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(r, { ignoreSearch: false });
    const net = fetch(r).then(res => { if (res && (res.ok || res.type === "opaque")) c.put(r, res.clone()); return res; }).catch(() => hit || (r.mode === "navigate" ? c.match("index.html") : undefined));
    return hit || net;
  }));
});
