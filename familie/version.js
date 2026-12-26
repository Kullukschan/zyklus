"use strict";
/* Version der App. Bei jeder neuen Version hier hochzählen; index.html, sw.js, build.sh und Scans.java prüft der Test mit. Die Nummer hinter jeder Datei in index.html sorgt dafür, dass der Browser nie alte und neue Teile mischt. */
const VERSION = { n: "1.34", d: "2026-12-26" };
const VER = {
  /** 1.10 ist neuer als 1.9 */
  newer: (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; },
  /** Version aus dem Text dieser Datei, wie sie online liegt */
  parse: s => { const m = /VERSION = \{ n: "(\d+(?:\.\d+){1,2})", d: "(\d{4}-\d\d-\d\d)" \}/.exec(s); return m ? { n: m[1], d: m[2] } : null; },
};
if (typeof module === "object" && module.exports) module.exports = { VERSION, VER };

if (typeof document !== "undefined") {
window.UPD = (() => {
  const IOS = !!NATIVE && NATIVE.os === "ios", BASE = NATIVE ? "https://kullukschan.github.io/zyklus/familie/" : "", date = d => L.dm(d) + d.slice(0, 4); let web = null, at = 0, fail = false, wait = null;
  const fresh = () => !IOS && !!web && VER.newer(web.n, VERSION.n);
  /** Nachsehen, was online liegt, höchstens alle 10 Minuten. Übertragen wird dabei nichts. */
  function look(now) {
    if (BG || IOS || !NATIVE && location.protocol === "file:") return Promise.resolve(); if (wait) return wait; if (!now && Date.now() - at < 6e5) return Promise.resolve(); at = Date.now();
    return wait = fetch(BASE + "version.js?t=" + at, { cache: "no-store" }).then(r => r.ok ? r.text() : "").then(t => { const w = VER.parse(t); fail = !w; const was = fresh(); if (w) web = w; if (fresh() !== was) head(); }).catch(() => { fail = true; }).then(() => { wait = null; });
  }
  /** Alle Dateien am Zwischenspeicher vorbei holen, dann neu starten. Eingetragenes liegt woanders und bleibt. */
  async function load() {
    if (NATIVE) return go("mehr", "version"); toast("Neue Version wird geladen …", 15000);
    try {
      const page = await fetch("index.html", { cache: "reload" }), t = page.ok ? await page.text() : ""; if (!t) throw 0;
      const F = ["./", "sw.js"].concat([...t.matchAll(/(?:src|href)="([^":]+\.(?:js|css|webmanifest|png)(?:\?v=[\d.]+)?)"/g)].map(m => m[1])), R = await Promise.all(F.map(f => fetch(f, { cache: "reload" }).then(r => r.arrayBuffer().then(() => r.ok)))); if (R.includes(false)) throw 0;
      location.reload(); // Der Service Worker erneuert sich danach selbst. Ihn vorher anzustoßen, ließ das Neuladen hängen.
    } catch (e) { toast("Das Laden hat nicht geklappt. Prüf die Internetverbindung.", 6000); }
  }
  /** Zeile oben auf jeder Seite */
  const band = () => fresh() ? `<button class="newv" id="nv">Version ${esc(web.n)} ist da. <b>${NATIVE ? "So geht es" : "Jetzt laden"}</b></button>` : "";
  const bind = () => { if ($("nv")) $("nv").onclick = load; if ($("vn")) $("vn").onclick = () => go("mehr", "version"); };
  PAGES.version = { t: "Version", s: () => "Version " + VERSION.n + " vom " + date(VERSION.d) + (fresh() ? ", neuere verfügbar" : ""), r: v => {
    const show = () => {
      if (!v.isConnected) return; const st = IOS ? "Neue Versionen kommen mit der nächsten iPhone-App." : wait ? "Ich sehe nach, ob es eine neuere gibt …" : fresh() ? `Online ist Version ${esc(web.n)} vom ${date(web.d)}.` : web && web.n === VERSION.n ? "Das ist die neueste Version." : web ? "Diese App ist neuer als die Version im Internet." : fail ? "Ob es eine neuere gibt, ließ sich gerade nicht prüfen." : "";
      v.innerHTML = `<p class="big">Version ${VERSION.n}</p><p>Vom ${date(VERSION.d)}, ${IOS ? "iPhone-App" : NATIVE ? "Android-App" : "im Browser"}. ${st}</p>${fresh() && NATIVE ? `<h2>Neue Version installieren</h2><p>Lade die neue <b>Familie.apk</b> aus eurem Claude-Projekt und installiere sie über diese App. Lösch die alte vorher nicht, sonst gehen Angaben verloren, die nur auf diesem Handy liegen.</p>` : ""}${IOS ? "" : `<div class="row">${NATIVE ? "" : `<button class="btn${fresh() ? " main" : ""}" id="v1">${fresh() ? "Neue Version laden" : "App neu laden"}</button>`}<button class="btn" id="v2">Noch einmal prüfen</button></div>`}
        ${NATIVE ? "" : '<p class="mute">Neu laden holt alle Teile der App frisch aus dem Internet. Deine Einträge bleiben erhalten.</p>'}<p class="mute">Die Version steht auf jeder Seite oben rechts. Vergleiche sie auf euren Geräten, wenn etwas unterschiedlich aussieht.</p>`;
      if ($("v1")) $("v1").onclick = load; if ($("v2")) $("v2").onclick = () => { const p = look(true); show(); p.then(show); };
    }; const p = look(!web); show(); p.then(show);
  } };
  return { look, band, bind, load };
})();
}
