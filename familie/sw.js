/* Offline-Fähigkeit: nur App-Dateien zwischenspeichern, keine Familiendaten. */
// Die Modelle für Bild und Ton sind groß und ändern sich nur mit ihrem Dateinamen. Sie bleiben über neue Versionen der App hinweg liegen.
var BIG = "bildmodell", MODEL = /\/(bild|ton)\/\1-\d+\.onnx$/;
var CACHE = "familie-1.53";
var FILES = ["./", "index.html", "style.css", "logic.js", "demo.js", "zeichen.js", "app.js", "tags.js", "leute.js", "geld.js", "toepfe.js", "ocr.js", "vorrat.js", "rezepte.js", "plan.js", "beleg.js", "fahrplan.js", "taetig.js", "arbeit.js", "import.js", "kalimp.js", "produkt.js", "bild.js", "scan.js", "auto.js", "sicherung.js", "album.js", "erinnern.js", "woche.js", "health.js", "nacht.js", "schlafimp.js", "sport.js", "fitimp.js", "zeitachse.js", "wach.js", "frei.js", "geraete.js", "pflanzen.js", "fern.js", "smart.js", "etikett.js", "bons.js", "kassen.js", "ausgaben.js", "liste.js", "bank.js", "sprache.js", "version.js", "start.js", "../model.js", "../qrcode.js", "manifest.webmanifest", "icon-180.png", "icon-192.png"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); })); })); self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return /^familie-/.test(k) && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (MODEL.test(u.pathname)) {
    e.respondWith(caches.open(BIG).then(function (c) {
      return c.match(e.request).then(function (r) {
        return r || fetch(e.request).then(function (n) {
          if (n.ok) { var copy = n.clone(); e.waitUntil(c.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return new URL(k.url).pathname.replace(/-\d+\.onnx$/, "") === u.pathname.replace(/-\d+\.onnx$/, ""); }).map(function (k) { return c.delete(k); })); }).then(function () { return c.put(e.request, copy); }).catch(function () { /* kein Platz: nächstes Mal neu laden */ })); }
          return n;
        });
      });
    }));
    return;
  }
  // „no-cache“ fragt immer beim Server nach. Sonst käme bis zu zehn Minuten lang noch die alte Version.
  e.respondWith((/version\.js\?/.test(u.href) ? fetch(e.request) : fetch(e.request, { cache: e.request.cache === "reload" ? "reload" : "no-cache" })).then(function (r) {
    if (r.ok && !u.search) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match("index.html"); }); }));
});
// Tippen auf eine Erinnerung öffnet die App an der passenden Stelle
self.addEventListener("notificationclick", function (e) {
  e.notification.close(); var go = e.notification.data && e.notification.data.go;
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(function (c) { if (!c.length) return self.clients.openWindow("./"); if (go) c[0].postMessage({ go: go }); return c[0].focus(); }));
});
