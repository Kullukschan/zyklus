/* Verbindung zur Schaltzentrale zu Hause. Beide Seiten bauen nur ausgehende Verbindungen zum Vermittler ntfy auf, am Router bleibt alles zu.
   Der Vermittler sieht verschlüsselte Päckchen und hebt sie nicht auf. Den Schlüssel kennen nur dieses Gerät und das Handy zu Hause.
   Gegenstück: schaltzentrale/android/src/de/didi/schaltzentrale/kern/Fernzugriff.java */
"use strict";
const FERN = (() => {
  const SERVER = "https://ntfy.sh", CODE = /^SCHALTZENTRALE1\|([A-HJ-NP-Z2-9]{20})$/, IDLE = 6e5, SILENT = 1e5;
  const te = new TextEncoder(), td = new TextDecoder(), C = () => globalThis.crypto, sleep = ms => new Promise(r => setTimeout(r, ms));
  const b64 = b => btoa(String.fromCharCode(...b)), unb = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), rnd = n => C().getRandomValues(new Uint8Array(n)), hex = b => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  /** Code aus dem QR-Bild oder abgetippt, mit oder ohne Leerzeichen; null, wenn es keiner ist */
  function code(t) { t = String(t || "").trim().toUpperCase(); const m = CODE.exec(t); if (m) return m[1]; const x = t.replace(/[\s-]/g, ""); return CODE.test("SCHALTZENTRALE1|" + x) ? x : null; }
  async function keys(secret) {
    const k = await C().subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), h = async t => new Uint8Array(await C().subtle.sign("HMAC", k, te.encode("schaltzentrale " + t)));
    return { aes: await C().subtle.importKey("raw", await h("schluessel"), "AES-GCM", false, ["encrypt", "decrypt"]), hin: "sz" + hex(await h("fach hin")).slice(0, 40), her: "sz" + hex(await h("fach her")).slice(0, 40) };
  }
  async function seal(K, o, way = "hin") { const iv = rnd(12), c = new Uint8Array(await C().subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(way) }, K.aes, te.encode(JSON.stringify(o)))), b = new Uint8Array(12 + c.length); b.set(iv); b.set(c, 12); return b64(b); }
  async function unseal(K, s, way = "her") { const b = unb(s); return JSON.parse(td.decode(await C().subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12), additionalData: te.encode(way) }, K.aes, b.slice(12)))); }
  const OFFLINE = "Der Vermittler ntfy.sh ist nicht zu erreichen. Prüfe die Internetverbindung.", fail = (c, m) => Object.assign(new Error(m), { code: c });

  /* ntfy.sh nimmt keine Nachrichten von Webseiten an, nur von Apps und Programmen: https://docs.ntfy.sh/publish/#publishing-from-a-website
     Deshalb verschickt in der Android-App der Java-Teil die Päckchen. Im Browser und auf dem iPhone geht es nicht. Zuhören darf auch die Seite. */
  const N = () => { const n = globalThis.FamNative; return n && n.fernSend ? n : null; }, can = server => (server || SERVER) !== SERVER || typeof document === "undefined" || !!N(), NOAPP = "Koppeln und Schalten geht nur in der Android-App der Familie, ab Version 1.47.", sent = {}; let num = 0;
  /** Antwort des Java-Teils */
  function native(d) { const f = sent[d.id]; delete sent[d.id]; if (f) f(d); }
  /** Ein Päckchen abschicken. Liefert { status, body } und scheitert nur, wenn der Vermittler nicht zu erreichen ist. */
  async function send(server, fach, text) {
    if (!can(server)) throw fail("app", NOAPP); const n = server === SERVER && N();
    if (!n) { const r = await fetch(server + "/" + fach + "?cache=no&firebase=no", { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", body: text }); return { status: r.status, body: await r.text().catch(() => "") }; }
    return new Promise((ok, no) => { const id = "f" + (++num), t = setTimeout(() => native({ id, err: true }), 25000); sent[id] = d => { clearTimeout(t); d.err ? no(new Error("Netz")) : ok(d); }; n.fernSend(id, fach, text); });
  }
  function refused(r) {
    let d = {}; try { d = JSON.parse(r.body) || {}; } catch (e) { /* keine Angabe */ }
    if (r.status !== 429) return fail("server", r.status === 403 ? "Der Vermittler ntfy.sh nimmt den Befehl nicht an (Fehler 403). An deinem Internet liegt es nicht." : "Der Vermittler antwortet mit Fehler " + r.status + ".");
    return fail("voll", d.code === 42908 ? "Über diesen Internetanschluss ist die Tagesgrenze des Vermittlers erreicht. Im Mobilfunknetz teilen sich viele einen Anschluss, versuch es dann im WLAN." : "Zu viel auf einmal. Warte ein paar Sekunden.");
  }

  /** Leitung zu einem Schlüssel. on(Geräte): neuer Stand; gone(): Dieses Gerät wurde zu Hause entfernt. */
  function link(secret, o = {}) {
    const server = o.server || SERVER, wait = {}, sets = {}, plans = {}; let K = null, off = o.off || 0, last = 0, ctl = null, up = null, idle = null;
    async function take(line) {
      let m; try { m = JSON.parse(line); } catch (e) { return; } if (m.event !== "message") return;
      let a; try { a = await unseal(K, m.message); } catch (e) { return; } // nicht von zu Hause
      if (a.weg) { close(); if (o.gone) o.gone(); return; }
      const w = a.zu && wait[a.zu];
      if (a.g) {
        const s = sets[a.s] = sets[a.s] || []; s[a.teil] = a.g; if (s.filter(Boolean).length < a.von) return; delete sets[a.s];
        // Ein alter Stand darf einen neuen nicht überschreiben. Antworten auf eigene Fragen sind immer neu.
        if (w || a.s > last) { last = a.s; if (o.on) o.on([].concat(...s)); }
      }
      // Timer und Uhrzeiten kommen als Text in Stücken
      if (typeof a.p === "string") { const s = plans[a.s] = plans[a.s] || []; s[a.teil] = a.p; if (s.filter(x => x != null).length < a.von) return; delete plans[a.s]; a.plan = JSON.parse(s.join("")); }
      if (w) w(a);
    }
    /** Leitung öffnen; fertig, sobald der Vermittler bereit ist. Bricht sie ab, kommt sie von selbst wieder. */
    function open() {
      clearTimeout(idle); idle = setTimeout(close, IDLE); if (up) return up;
      const me = ctl = new AbortController(); let ok, no; const p = up = new Promise((a, b) => { ok = a; no = b; });
      (async () => {
        K = K || await keys(secret); let n = 0, once = false;
        while (ctl === me) {
          const one = new AbortController(), stop = () => one.abort(); me.signal.addEventListener("abort", stop); let dog = setTimeout(stop, 15000);
          try {
            const r = await fetch(server + "/" + K.her + "/json", { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: one.signal }); if (!r.ok) throw fail(r.status === 429 ? "voll" : "server", "Der Vermittler antwortet mit Fehler " + r.status + ".");
            const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
            for (;;) {
              const x = await rd.read(); if (x.done) break; clearTimeout(dog); dog = setTimeout(stop, SILENT); buf += dec.decode(x.value, { stream: true }); if (!once) { once = true; ok(); } n = 0;
              for (let i; (i = buf.indexOf("\n")) >= 0;) { const l = buf.slice(0, i); buf = buf.slice(i + 1); await take(l); } if (buf.length > 20000) break;
            }
          } catch (e) { if (!once) { if (ctl === me) { ctl = null; up = null; } no(e.code === "voll" || e.code === "server" ? e : fail("netz", OFFLINE)); return; } }
          finally { clearTimeout(dog); me.signal.removeEventListener("abort", stop); one.abort(); }
          if (ctl === me) await sleep(Math.min(30000, 1000 * 2 ** n++));
        }
        if (!once) no(fail("zu", "Abgebrochen."));
      })().catch(no);
      p.catch(() => { }); return p;
    }
    function close() { clearTimeout(idle); const c = ctl; ctl = null; up = null; if (c) c.abort(); }
    /** Befehl schicken und auf die Antwort warten. Dieselbe Nummer führt die Schaltzentrale nur einmal aus, deshalb darf nachgefasst werden. */
    async function ask(b, ms = 20000, again) {
      if (!can(server)) throw fail("app", NOAPP); await open(); const id = hex(rnd(12)), end = Date.now() + ms; let ans = null, wake = () => { }; wait[id] = a => { ans = a; wake(); };
      try {
        for (let i = 0; i < 3 && !ans && Date.now() < end; i++) {
          const text = await seal(K, Object.assign({ id, t: Date.now() + off }, b)); let r; try { r = await send(server, K.hin, text); } catch (e) { throw e.code ? e : fail("netz", OFFLINE); }
          if (r.status < 200 || r.status > 299) throw refused(r);
          if (!ans) await new Promise(ok => { wake = ok; setTimeout(ok, i === 2 ? end - Date.now() : Math.min(6000, end - Date.now())); });
        }
      } finally { delete wait[id]; }
      if (!ans) throw fail("stumm", "Die Schaltzentrale zu Hause antwortet nicht. Ist das alte Handy an und im WLAN?");
      if (ans.uhr) { if (again) throw fail("uhr", "Die Uhren der beiden Handys passen nicht zusammen."); off = ans.t - Date.now(); if (o.clock) o.clock(off); return ask(b, ms, true); }
      if (!ans.ok) throw fail("nein", ans.f || "Das hat nicht geklappt."); return ans;
    }
    return { open, close, ask, live: () => !!up };
  }
  /** Koppeln: Der Code vom Bildschirm dient nur dazu, einmal einen eigenen, zufälligen Schlüssel zu übergeben. Liefert ihn als Text. */
  async function pair(c, name, server) {
    const neu = b64(rnd(32)), l = link(te.encode(c), { server });
    try { await l.ask({ b: "koppeln", neu, name }); return neu; } catch (e) { throw e.code === "stumm" ? fail("stumm", "Die Schaltzentrale meldet sich nicht. Ist der Code noch zu sehen und das alte Handy im WLAN?") : e; } finally { l.close(); }
  }
  return { SERVER, NOAPP, can, native, code, keys, seal, unseal, pair, link: (s, o) => link(unb(s), o) };
})();
if (typeof module === "object" && module.exports) module.exports = FERN;
