/* Offline-Fähigkeit: nur App-Dateien zwischenspeichern, keine Familiendaten. */
var CACHE = "familie-v2";
var FILES = ["./", "index.html", "style.css", "logic.js", "demo.js", "app.js", "geld.js", "ocr.js", "vorrat.js", "arbeit.js", "import.js", "produkt.js", "scan.js", "health.js", "start.js", "../model.js", "../qrcode.js", "manifest.webmanifest", "icon-180.png", "icon-192.png"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); })); self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return /^familie-/.test(k) && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match("index.html"); }); }));
});
