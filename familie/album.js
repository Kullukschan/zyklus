"use strict";
/* Sicherung nach OneDrive über das Fotoalbum. Die OneDrive-App lädt von selbst nur Bilder und Videos hoch. Deshalb legt das Handy alles mit Bild-Endung in ein eigenes Album:
   TON_ Tonaufnahme (unveränderte WAV-Datei), BON_ Foto vom Kassenbon (echtes JPEG), DAT_ alle übrigen Bereiche in einem Paket.
   Am Computer holt die App im Browser diese Dateien aus dem Bilderordner von OneDrive und legt sie unter ihrem richtigen Namen in den Sicherungsordner. Andere Dateien dort fasst sie nicht an.
   Erst wenn die Kopie zurückgelesen ist und stimmt, verschwindet die Datei aus dem Bilderordner. Eine Prüfsumme über den Abgleich sagt dem Handy Bescheid, erst dann räumt es sein Album auf.
   Aus der App selbst gehen Aufnahmen und Bonfotos nach zwei Monaten, und nur mit dieser Bestätigung. */
const ALM = (() => {
  const DAYS = 62, MAGIC = "FAMDAT1";
  const word = (s, n) => String(s == null ? "" : s).normalize("NFC").replace(/[^\p{L}\p{N} .-]+/gu, " ").replace(/\s+/g, " ").replace(/^[. ]+/, "").slice(0, n || 40).replace(/[. ]+$/, "");
  const two = n => String(n).padStart(2, "0"), day = t => { const d = new Date(t); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()); }, clock = t => { const d = new Date(t); return two(d.getHours()) + "-" + two(d.getMinutes()) + "-" + two(d.getSeconds()); };
  const ton = (t, art, who, dev) => ["TON", day(t), clock(t), word(art) || "Aufnahme", word(who) || "Familie", dev].join("_") + ".jpg";
  const bon = (d, name, hash, who, dev) => ["BON", d, word(name) || "Bon", hash.slice(0, 8), word(who) || "Familie", dev].join("_") + ".jpg";
  const dat = (t, who, dev) => ["DAT", day(t), clock(t), word(who) || "Familie", dev].join("_") + ".jpg";
  const W = "([^_/\\\\]{1,40}?)", D = "(\\d{4}-\\d\\d-\\d\\d)", C = "(\\d\\d-\\d\\d-\\d\\d)", V = "([0-9a-f]{4})", END = "(?: ?\\(\\d{1,3}\\))?\\.jpe?g$"; // „(1)“ hängen Handy und OneDrive bei gleichem Namen an
  const RT = new RegExp("^TON_" + D + "_" + C + "(?:_" + W + "_" + W + "_" + V + ")?" + END, "iu"), RB = new RegExp("^BON_" + D + "_" + W + "_([0-9a-f]{8})_" + W + "_" + V + END, "iu"), RD = new RegExp("^DAT_" + D + "_" + C + "_" + W + "_" + V + END, "iu");
  /** Dateiname → was es ist, sonst null. Alles andere im Ordner gehört nicht uns. */
  function parse(n) {
    n = String(n).normalize("NFC"); let m = RT.exec(n); if (m) return { k: "TON", d: m[1], t: m[2], art: m[3] || "", who: m[4] || "", dev: (m[5] || "").toLowerCase() };
    m = RB.exec(n); if (m) return { k: "BON", d: m[1], n: m[2], h: m[3].toLowerCase(), who: m[4], dev: m[5].toLowerCase() }; m = RD.exec(n); return m ? { k: "DAT", d: m[1], t: m[2], who: m[3], dev: m[4].toLowerCase() } : null;
  }
  /** Wohin gehört eine Aufnahme oder ein Foto im Sicherungsordner? me: Name, falls keiner im Dateinamen steht */
  const target = (p, me) => p.k === "TON" ? { dir: ["Schlaf - " + (p.who || word(me) || "Familie"), "Aufnahmen"], name: p.d + " " + p.t.replace(/-/g, "_") + " Familien-App" + (p.art ? " " + p.art : "") + ".wav" } : { dir: ["Kassenbons"], name: p.d + " " + p.n + " " + p.h + ".jpg" };
  /** Pakete mehrerer Geräte: je Gerät zählt nur das neueste noch nicht gelesene, ältere sind überholt. Reihenfolge: das neueste zuletzt, es gilt dann für alles Gemeinsame. */
  function plan(X, seen) { const N = {}; X.forEach(x => { const k = x.p.who + "|" + x.p.dev, s = x.p.d + x.p.t; if (s > (seen[k] || "") && (!N[k] || s > N[k].s)) N[k] = { s, k, x }; }); return Object.values(N).sort((a, b) => a.s < b.s ? -1 : 1); }
  /** Private Angaben (f.v) gelten für das Gerät, von dem sie kommen. Geräte unter „Meine Geräte“ (kid) haben alle denselben Stand und teilen sich die Dateien. Ein weiteres Gerät ohne diese Verbindung bekommt eigene, damit es nichts Vollständigeres ersetzt.
      old: { dev, kid } des Geräts, dem die Dateien ohne Zusatz gehören */
  const owner = (old, dev, kid) => !old || kid || !old.kid && old.dev === dev;
  const beside = (name, dev) => name.replace(/(\.\w+)$/, " (Gerät " + dev + ")$1");
  const u32 = (B, i) => B[i] + B[i + 1] * 256 + B[i + 2] * 65536 + B[i + 3] * 16777216, chars = (B, i, n) => String.fromCharCode(...B.subarray(i, i + n));
  /** Ist der Inhalt wirklich das, was der Name sagt, und vollständig? */
  function whole(p, B) {
    if (p.k === "TON") return B.length > 44 && chars(B, 0, 4) === "RIFF" && chars(B, 8, 4) === "WAVE" && u32(B, 4) + 8 <= B.length + 1;
    if (p.k === "BON") return B.length > 100 && B[0] === 255 && B[1] === 216 && B[B.length - 2] === 255 && B[B.length - 1] === 217;
    return B.length > 40 && chars(B, 0, 7) === MAGIC;
  }
  /** Paket: Kennung, 1 Byte Art (1 gepackt, 2 verschlüsselt), 10 Zeichen Schlüsselkennung, Inhalt */
  function wrap(flags, kid, body) { const B = new Uint8Array(18 + body.length); [...MAGIC].forEach((c, i) => { B[i] = c.charCodeAt(0); }); B[7] = flags; [...String(kid || "").padEnd(10, "-").slice(0, 10)].forEach((c, i) => { B[8 + i] = c.charCodeAt(0); }); B.set(body, 18); return B; }
  const open = B => ({ gz: !!(B[7] & 1), enc: !!(B[7] & 2), kid: chars(B, 8, 10).replace(/-+$/, ""), body: B.subarray(18) });
  /** Nur einfache Namen, nie ein Weg nach draußen */
  const okPath = p => typeof p === "string" && p.length < 200 && /^[^/\\:*?"<>|\x00-\x1f]+\/[^/\\:*?"<>|\x00-\x1f]+\.(csv|txt|json)$/.test(p) && !p.split("/").some(x => /^\.|[. ]$/.test(x));
  /** Darf eine Aufnahme aus der App? Nur bestätigt, unverändert und alt genug */
  const due = (t, b, o, now) => !!(o && o.ok && o.b === b) && now - t > DAYS * 864e5;
  return { DAYS, word, day, ton, bon, dat, parse, target, whole, wrap, open, okPath, due, plan, owner, beside };
})();
if (typeof module === "object" && module.exports) module.exports = ALM;

if (typeof document !== "undefined") window.ALBUM = (() => {
  const KEY = "familie-album", SUB = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder(), DAY = 864e5; let C = {}; try { C = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* neu beginnen */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(C)); return true; } catch (e) { return false; } };
  const sha = async B => [...new Uint8Array(await SUB.digest("SHA-256", B))].map(x => x.toString(16).padStart(2, "0")).join(""), un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)), to64 = B => { let s = ""; for (let i = 0; i < B.length; i += 8190) s += btoa(String.fromCharCode.apply(null, B.subarray(i, i + 8190))); return s; };
  const pipe = async (B, S1) => new Uint8Array(await new Response(new Blob([B]).stream().pipeThrough(S1)).arrayBuffer()), aes = k => SUB.importKey("raw", b64d(k), "AES-GCM", false, ["encrypt", "decrypt"]);
  const phone = () => !!NATIVE && !!NATIVE.albumData && NATIVE.albumCan() && !DEMO, pc = () => !NATIVE && !!window.showDirectoryPicker && !DEMO, on = () => phone() && !!C.on && !!S.me;
  /** Vier Zeichen, die dieses Gerät im Dateinamen kennzeichnen */
  const dev = () => { if (!C.dev) { C.dev = [...crypto.getRandomValues(new Uint8Array(2))].map(x => x.toString(16).padStart(2, "0")).join(""); keep(); } return C.dev; };
  let run = null, prog = ""; const say = t => { prog = t; if ($("al1")) $("al1").textContent = t; }, redraw = () => { if (V.sub === "sicherung" && $("modal").classList.contains("hidden")) quiet(render); };
  /** Prüfsummen, die ein Computer bestätigt hat */
  const proofs = () => new Set(all("share").filter(s => s.kind === "alb").flatMap(s => s.h || [])), short = h => h.slice(0, 20);

  // ---------------------------------------------------------------- Handy: ins Album legen und aufräumen
  /** C.f[Schlüssel] = { n: Name im Album, h: Prüfsumme, b: Größe, at, ok: am Computer einsortiert, x: aus dem Album entfernt }. Schlüssel: Aufnahme „id/datei“, Foto „bon/Eintrag/Prüfsumme“, Paket „dat/Zeit“ */
  const have = () => { try { return new Set(JSON.parse(NATIVE.albumList())); } catch (e) { return null; } };
  const clean = o => { if (NATIVE.albumDelete(o.n)) { o.x = 1; return true; } return false; };
  function put1(k, n, B, h, native) { if (!native()) throw new Error("Die Datei ließ sich nicht ins Album legen. Ist genug Platz frei?"); C.f[k] = { n, h: short(h), b: B.length, at: Date.now() }; keep(); }
  function receipts() {
    const P = proofs(), L1 = have(); Object.keys(C.f).forEach(k => {
      const o = C.f[k]; if (!o.ok && P.has(o.h)) o.ok = 1; const dat = k.startsWith("dat/"); if (!o.x && (o.ok || dat && k !== "dat/" + C.dat)) { if (L1 && !L1.has(o.n)) o.x = 1; else clean(o); }
      if (dat && o.x && (o.ok || k !== "dat/" + C.dat)) { if (o.ok) C.last = Math.max(C.last || 0, o.at); delete C.f[k]; }
      else if (!dat && !o.ok && L1 && !L1.has(o.n) && Date.now() - o.at > 30 * DAY) delete C.f[k]; // von Hand gelöscht und nie angekommen: noch einmal
    }); keep();
  }
  async function sounds(end) {
    const G = HEALTH.data(), L1 = NACHT.clipList().filter(c => c.b > 58 && !C.f[c.id + "/" + c.f]); let n = 0; for (const c of L1) {
      if (Date.now() > end) return false; const x = (G.clips || {})[c.id + "/" + c.f] || {}, art = x.k || (x.p || [])[0]; if (!art && Date.now() - c.t < DAY) continue; // erst einordnen lassen, dann steht die Art im Namen
      say("Tonaufnahmen, noch " + (L1.length - n++)); const r = await fetch("/native/clip/" + c.id + "/" + c.f); if (!r.ok) continue; const B = new Uint8Array(await r.arrayBuffer()); if (B.length !== c.b) continue;
      const name = ALM.ton(c.t, art && art !== "nichts" ? NACHT.catName(art) : "", pname(S.me), dev()); put1(c.id + "/" + c.f, name, B, await sha(B), () => NATIVE.albumClip(name, c.id, c.f));
    } return true;
  }
  async function photos(end) {
    for (const e of await BONPIC.list()) for (const u of e.p) {
      if (Date.now() > end) return false; const t = u.slice(u.indexOf(",") + 1), B = un64(t), h = await sha(B), k = "bon/" + e.id + "/" + h.slice(0, 8); if (C.f[k]) continue; say("Fotos von Kassenbons"); const m = get(e.id) || {}, name = ALM.bon(m.d || ALM.day(e.at), m.t || m.cat, h, pname(S.me), dev());
      put1(k, name, B, h, () => NATIVE.albumData(name, t));
    } return true;
  }
  /** Alle übrigen Bereiche: dieselben Tabellen, Texte und Sicherungsdateien, die sonst der Computer schreibt */
  async function data(manual) {
    say("Alle übrigen Daten"); const GH = await HEALTH.forBackup(), me = {}; if (GH[S.me]) me[S.me] = GH[S.me]; if (me[S.me] && me[S.me].bad) throw new Error("Private Angaben eines anderen Geräts sind noch nicht vollständig angekommen. Die App versucht es später noch einmal.");
    const cal = !BG && S.conn && (manual || !C.kal || Date.now() - C.kal > 7 * DAY), KE = cal ? await BACKUP.oldEvents() : null, Z = await ZEIT.forBackup(), O = {}; BACKUP.files(null, {}, KE, null).forEach(f => { O[f.dir + "/" + f.name] = f.text; });
    const F = BACKUP.files(null, me, KE, Z).map(f => { const p = f.dir + "/" + f.name; return Object.assign({ p, t: f.text }, O[p] === f.text ? {} : { v: 1 }); }); F.push({ p: "Sicherung/Familie-Sicherung " + today().slice(0, 7) + ".json", t: BACKUP.full() });
    const n = Object.keys(S.items).length + Object.values(me).reduce((s, x) => s + ["stats", "days", "steps", "sp"].reduce((a, k) => a + Object.keys(x.d[k] || {}).length, 0), 0) + (Z ? Z.list.length : 0);
    if (C.n > 20 && n < C.n / 2 && !(manual && confirm("Auf diesem Handy sind nur noch " + n + " Angaben, bei der letzten Sicherung waren es " + C.n + ". Trotzdem sichern?"))) throw new Error("Auf diesem Handy sind viel weniger Angaben als beim letzten Mal. Prüfe das bitte und sichere dann von Hand.");
    const same = short(await sha(enc.encode(F.map(f => f.p + "\n" + BACKUP.body(f.t)).join("\n\n")))); if (same === C.same && !manual) { C.day = today(); return keep(); }
    const now = Date.now(), os = HEALTH.data().os; let B = enc.encode(JSON.stringify({ v: 1, at: now, kid: os ? os.kid : "", files: F })), fl = 0; if (window.CompressionStream) { B = await pipe(B, new CompressionStream("gzip")); fl = 1; }
    if (os) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await SUB.encrypt({ name: "AES-GCM", iv }, await aes(os.k), B)); B = new Uint8Array(12 + c.length); B.set(iv); B.set(c, 12); fl |= 2; }
    B = ALM.wrap(fl, os && os.kid, B); const name = ALM.dat(now, pname(S.me), dev()); put1("dat/" + now, name, B, await sha(B), () => NATIVE.albumData(name, to64(B))); Object.assign(C, { dat: now, day: today(), same, n }, KE ? { kal: now } : {}); keep(); receipts(); // das ältere Paket ist damit überholt
  }
  /** Nach zwei Monaten aus der App nehmen, was am Computer sicher liegt */
  async function trim() {
    if (BG || C.tr === today()) return; const now = Date.now(), L1 = NACHT.clipList(); L1.forEach(c => { if (ALM.due(c.t, c.b, C.f[c.id + "/" + c.f], now)) NACHT.away(c.id, c.f); });
    for (const e of await BONPIC.list()) { let ok = now - e.at > ALM.DAYS * DAY; for (const u of ok ? e.p : []) { const B = un64(u.slice(u.indexOf(",") + 1)); if (!ALM.due(e.at, B.length, C.f["bon/" + e.id + "/" + (await sha(B)).slice(0, 8)], now)) ok = false; } if (ok) { (C.w = C.w || {})[e.id] = 1; if (!keep()) return; await BONPIC.away(e.id); } }
    const live = new Set(NACHT.clipList().map(c => c.id + "/" + c.f)); Object.keys(C.f).forEach(k => { const o = C.f[k]; if (o.x && o.ok && now - o.at > 90 * DAY && !k.startsWith("bon/") && !live.has(k)) delete C.f[k]; }); C.tr = today(); keep();
  }
  function phoneRun(manual, end) {
    return run = (async () => { try { C.f = C.f || {}; receipts(); const a = await sounds(end), b = a && await photos(end); if (Date.now() < end && (manual || C.day !== today() && (!S.conn || Date.now() - S.synced < 36e5))) await data(manual); if (b) await trim(); C.err = ""; C.at = Date.now(); if (manual) toast("Liegt im Album. OneDrive lädt es von selbst hoch.", 5000); } catch (e) { C.err = e.message || "Das hat nicht geklappt."; if (manual) toast(C.err, 6000); } })().then(done);
  }
  const done = () => { run = null; prog = ""; keep(); redraw(); };

  // ---------------------------------------------------------------- Computer: einsortieren
  let src = null; const may = async ask => { if (!src) return false; const o = { mode: "readwrite" }; return await src.queryPermission(o) === "granted" || !!ask && await src.requestPermission(o) === "granted"; };
  /** Unsere Dateien im Bilderordner, auch in Unterordnern nach Jahr und Monat */
  async function find(dir, deep) { const out = []; for await (const h of dir.values()) { if (h.kind === "directory") { if (deep && /^\d{2,4}\b/.test(h.name)) out.push(...await find(h, deep - 1)); } else { const p = ALM.parse(h.name); if (p) out.push({ dir, name: h.name, h, p }); } } return out; }
  const read = async h => new Uint8Array(await (await h.getFile()).arrayBuffer());
  /** Schreiben und zurücklesen. Steht unter dem Namen etwas anderes, bekommt die neue Datei eine Nummer. */
  async function store(path, name, B, h) {
    let d = await BACKUP.root(); for (const x of path) d = await d.getDirectoryHandle(x, { create: true });
    for (let i = 1; i < 50; i++) {
      const n = i === 1 ? name : name.replace(/(\.\w+)$/, " " + i + "$1"); let f = null; try { f = await d.getFileHandle(n); } catch (e) { if (e.name !== "NotFoundError") throw e; } if (f) { const o = await read(f); if (o.length && await sha(o) !== h) continue; if (o.length) return; }
      f = f || await d.getFileHandle(n, { create: true }); const w = await f.createWritable(); try { await w.write(B); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* schon zu */ } throw e; } if (await sha(await read(f)) !== h) throw new Error("„" + n + "“ ließ sich nicht richtig speichern."); return;
    } throw new Error("Für „" + name + "“ gibt es schon zu viele Dateien.");
  }
  async function unpack(B) {
    const o = ALM.open(B), os = HEALTH.data().os; let D = o.body; if (o.enc) { if (!os || os.kid !== o.kid) throw Object.assign(new Error("Das Datenpaket vom Handy ist verschlüsselt. Nimm diesen Computer unter „Mehr“, „Meine Geräte“ dazu, dann kann er es öffnen."), { wait: 1 }); D = new Uint8Array(await SUB.decrypt({ name: "AES-GCM", iv: D.slice(0, 12) }, await aes(os.k), D.slice(12))); }
    if (o.gz) D = await pipe(D, new DecompressionStream("gzip")); const j = JSON.parse(dec.decode(D)); if (j.v !== 1 || !Array.isArray(j.files) || !j.files.length || !j.files.every(f => ALM.okPath(f.p) && typeof f.t === "string")) throw new Error("Das Datenpaket vom Handy ist nicht lesbar."); return j;
  }
  /** Bestätigung an das Handy. Alte Zettel räumt der Computer nach einem halben Jahr weg. */
  function confirm1() { if (!S.conn || !S.me || !(C.q || []).length) return; const h = C.q.splice(0, 1000), old = all("share").filter(s => s.kind === "alb" && Date.now() - s.at > 180 * DAY); quiet(() => { put("share", { who: S.me, kind: "alb", at: Date.now(), h }, "alb-" + uid()); if (old.length) putMany(old.map(s => ({ id: s.id, del: true }))); }); keep(); if (C.q.length) confirm1(); }
  function pcRun(manual) {
    return run = (async () => {
      let n = 0; const bad = []; C.q = C.q || []; try {
        if (!await BACKUP.root(manual) || !await may(manual)) { if (manual) throw new Error("Der Browser darf nicht in beide Ordner schreiben. Tippe noch einmal auf „Jetzt einsortieren“ und erlaube es."); return; }
        const X = await find(src, 2), P = X.filter(x => x.p.k === "DAT"), off = async (x, h) => { C.q.push(short(h)); if (!keep()) throw new Error("Der Speicher des Browsers ist voll."); await x.dir.removeEntry(x.name); n++; };
        for (const x of X.filter(x => x.p.k !== "DAT")) { say("Wird einsortiert, noch " + (X.length - n)); try { const B = await read(x.h); if (!ALM.whole(x.p, B)) { bad.push(x.name); continue; } const h = await sha(B), T = ALM.target(x.p, pname(S.me)); await store(T.dir, T.name, B, h); await off(x, h); } catch (e) { if (e.name === "NotAllowedError") throw e; bad.push(x.name); } }
        let wait = ""; const seen = C.seen = C.seen || {}, top = C.top = C.top || {}, priv = C.priv = C.priv || {};
        for (const { s, k, x } of ALM.plan(P, seen)) { say("Daten vom Handy werden ausgepackt …"); try { const B = await read(x.h); if (!ALM.whole(x.p, B)) continue; const j = await unpack(B), w = x.p.who, own = ALM.owner(priv[w], x.p.dev, j.kid), root = await BACKUP.root();
          // Älter als das, was ein anderes Gerät schon geliefert hat: Gemeinsames und Abgeglichenes bleibt beim neueren Stand
          for (const f of j.files) { let [d, name] = f.p.split("/"); if (f.v ? own && j.kid && s < ((priv[w] || {}).s || "") : s < (top[w] || "")) continue; if (f.v && !own) name = ALM.beside(name, x.p.dev); await BACKUP.write(await root.getDirectoryHandle(d, { create: true }), name, BACKUP.stamped({ name, text: f.t }, j.at)); }
          if (own && !(j.kid && s < ((priv[w] || {}).s || ""))) priv[w] = { dev: x.p.dev, kid: j.kid || "", s }; if (s > (top[w] || "")) top[w] = s; seen[k] = s; C.dats = Date.now(); if (!keep()) throw new Error("Der Speicher des Browsers ist voll."); } catch (e) { if (e.name === "NotAllowedError") throw e; if (e.wait) wait = e.message; } }
        for (const x of P) { try { if (x.p.d + x.p.t > (seen[x.p.who + "|" + x.p.dev] || "")) { if (!wait) bad.push(x.name); continue; } await off(x, await sha(await read(x.h))); } catch (e) { if (e.name === "NotAllowedError") throw e; bad.push(x.name); } }
        C.err = wait || (bad.length ? "Nicht einsortiert: " + bad.slice(0, 3).join(", ") + (bad.length > 3 ? " und " + (bad.length - 3) + " weitere" : "") + ". Die Dateien liegen noch im Bilderordner." : ""); C.sum = n || C.sum || 0; if (n) C.sat = Date.now(); C.at = Date.now(); if (manual) toast(C.err || (n ? n + (n === 1 ? " Datei" : " Dateien") + " einsortiert" : "Es ist nichts Neues da"), 5000);
      } catch (e) { C.err = e.name === "NotFoundError" ? "Einen der Ordner gibt es nicht mehr. Bitte wähle ihn neu." : e.name === "NotAllowedError" ? "Der Browser darf nicht in den Ordner schreiben." : e.message || "Das Einsortieren hat nicht geklappt."; if (manual) toast(C.err, 6000); } finally { confirm1(); }
    })().then(done);
  }
  async function choose() { try { const d = await showDirectoryPicker({ id: "familie-bilder", mode: "readwrite", startIn: "pictures" }), r = await BACKUP.root(); if (r && await r.isSameEntry(d)) return toast("Das ist der Sicherungsordner. Hier geht es um den Ordner, in den OneDrive die Bilder vom Handy legt.", 7000); src = d; C.src = d.name; C.err = ""; keep(); await BACKUP.store("readwrite", o => o.put(d, "bilder")); render(); if (r) pcRun(true); } catch (e) { if (e.name !== "AbortError") toast("Dieser Ordner lässt sich nicht freigeben.", 5000); } }
  async function start() { if (!pc() || !C.src) return; try { src = await BACKUP.store("readonly", o => o.get("bilder")) || null; } catch (e) { src = null; } quiet(render); tick(); }

  // ---------------------------------------------------------------- Ablauf und Seite
  /** Nach jedem Abgleich. ms: so lange darf es im Hintergrund dauern */
  function tick(ms) { if (run) return run; if (on()) return phoneRun(false, Date.now() + (ms || 6e5)); if (pc() && src && (!C.at || Date.now() - C.at > 3e5)) return pcRun(false); return Promise.resolve(); }
  const open1 = () => Object.values(C.f || {}).filter(o => !o.ok), oldest = () => open1().reduce((m, o) => Math.min(m, o.at), Date.now()), wait = () => Math.floor((Date.now() - oldest()) / DAY);
  const card = () => on() && wait() > 14 ? `<section class="hint"><h3>Die Sicherung wartet seit ${wait()} Tagen auf den Computer</h3><p>Öffne die Familien-App am PC im Browser, dann sortiert sie alles ein und das Album wird leer.</p><div class="row"><button class="btn small main" data-al>Ansehen</button></div></section>` : "";
  const bindCard = v => v.querySelectorAll("[data-al]").forEach(b => { b.onclick = () => go("mehr", "sicherung"); });
  function html() {
    const err = C.err ? `<p class="late">${esc(C.err)}</p>` : "";
    if (phone()) {
      if (!C.on) return `<h2>OneDrive über das Fotoalbum</h2><p>Die App legt alles in ein eigenes Album <b>Familien-App</b>: Tonaufnahmen, Fotos von Kassenbons und ein Paket mit allen übrigen Daten, von Geld bis Zeitachse. Die OneDrive-App lädt das Album hoch, und die Familien-App am PC packt alles in die richtigen Ordner.</p><p class="mute">Aufnahmen und Bonfotos liegen im Album unverschlüsselt. Andere Apps mit Zugriff auf deine Fotos können sie sehen. ${HEALTH.data().os ? "Das Datenpaket ist verschlüsselt." : "Das Datenpaket ist erst verschlüsselt, wenn du „Meine Geräte“ eingerichtet hast."}</p><div class="row"><button class="btn main" id="al2">Einschalten</button></div>`;
      const w = open1().length; return `<h2>OneDrive über das Fotoalbum</h2><p id="al1" role="status">${esc(prog || (w ? (w === 1 ? "Eine Datei wartet" : w + " Dateien warten") + " im Album darauf, dass der PC sie einsortiert." : "Alles ist am PC einsortiert."))}</p>${err}${C.last ? `<p>Die übrigen Daten kamen zuletzt mit dem Stand ${esc(BACKUP.when(C.last))} am PC an.</p>` : `<p><b>Einmal in der OneDrive-App einschalten:</b> Kontosymbol, Einstellungen, Kamerasicherung, „Sichern von Geräteordnern“, dort <b>Familien-App</b>.</p>`}<p class="mute">Ist etwas am PC angekommen, verschwindet es aus dem Album. In der App bleiben Aufnahmen und Bonfotos zwei Monate, alles andere bleibt ganz. Lösche nichts von Hand aus dem Album.</p><div class="row"><button class="btn main" id="al3">Jetzt ins Album legen</button><button class="btn" id="al4">Ausschalten</button></div>`;
    }
    if (pc()) return `<h2>Vom Handy einsortieren</h2><p>Lädt die OneDrive-App das Album „Familien-App“ hoch, liegen die Dateien hier im Bilderordner von OneDrive, meist <b>Bilder\\Eigene Aufnahmen</b>. Die App legt sie von dort in den Sicherungsordner. Deine eigenen Fotos fasst sie nicht an.</p>${!BACKUP.has() ? "<p>Wähle zuerst unten den Sicherungsordner.</p>" : ""}${src ? `<p id="al1" role="status">${esc(prog || (C.sat ? "Zuletzt " + BACKUP.when(C.sat) + " etwas einsortiert." : "Bisher war noch nichts da."))}</p>` : ""}${err}<div class="row">${src && BACKUP.has() ? '<button class="btn main" id="al5">Jetzt einsortieren</button>' : ""}<button class="btn${src ? "" : " main"}" id="al6"${BACKUP.has() ? "" : " disabled"}>${src ? "Anderer Bilderordner" : "Bilderordner wählen"}</button></div><p class="mute">Danach geht es von selbst, solange die App hier offen ist. Fragt der Browser nach den Ordnern, wähle „Bei jedem Besuch erlauben“.</p>`;
    return "";
  }
  function bind() {
    const go1 = f => () => { if (run) return toast("Das läuft schon"); say("Einen Moment …"); f(); };
    if ($("al2")) $("al2").onclick = () => { if (!S.me) return toast("Wähle zuerst oben auf „Heute“, wer du bist."); C.on = 1; C.f = C.f || {}; keep(); render(); phoneRun(true, Date.now() + 36e5); };
    if ($("al3")) $("al3").onclick = go1(() => phoneRun(true, Date.now() + 36e5)); if ($("al4")) $("al4").onclick = () => { delete C.on; keep(); render(); toast("Ausgeschaltet. Was schon im Album liegt, bleibt dort.", 5000); };
    if ($("al5")) $("al5").onclick = go1(() => pcRun(true)); if ($("al6")) $("al6").onclick = choose;
  }
  const sum = () => on() ? open1().length ? "Über das Fotoalbum, wartet auf den PC" : "Über das Fotoalbum, alles am PC" : "";
  /** Kommen die Daten gerade vom Handy, schreibt der Computer nicht zusätzlich seinen eigenen Stand */
  const fresh = () => !!C.dats && Date.now() - C.dats < 3 * DAY, gone = id => !!(C.w || {})[id];
  return { tick, start, html, bind, card, bindCard, sum, fresh, gone, ready: on };
})();
