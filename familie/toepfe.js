"use strict";
/* Monatsbeträge: wie viel Geld im Monat gemeinsam, für jede Person und für eigene Zwecke da ist, und was davon übrig bleibt.
   Gespeichert als Eintrag „cfg“ mit pt: 1, who (Person oder null für gemeinsam), own (selbst angelegt) und n (Name).
   s: { Monat: Cent } gilt ab diesem Monat, m: { Monat: Cent } nur in diesem. null heißt: kein Betrag. fix: auch feste Posten und Sparbeträge abziehen.
   Eine Ausgabe zählt beim Betrag aus x.pt (selbst angelegter), sonst bei dem der Person, der sie gehört. Kategorien und Budgets bleiben davon unberührt. */
const TOPF = (() => {
  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  /** Betrag eines Monats in Cent oder null */
  function amount(p, ym) { if (has(p.m, ym)) return p.m[ym]; const k = Object.keys(p.s || {}).filter(x => x <= ym).sort().pop(); return k ? p.s[k] : null; }
  /** Betrag festlegen. only: nur dieser Monat, sonst auch die folgenden. Frühere Monate ändern sich nie. */
  function set(p, ym, c, only) {
    const o = Object.assign({}, p, { s: Object.assign({}, p.s), m: Object.assign({}, p.m) }); if (only) o.m[ym] = c; else { o.s[ym] = c; delete o.m[ym]; } return o;
  }
  /** Zu welchem Betrag eine Ausgabe gehört. Gibt es den selbst angelegten nicht mehr, gilt wieder die Person. */
  function of(x, P) { return x.in ? null : x.pt && P.find(p => p.own && p.id === x.pt) || P.find(p => !p.own && p.who && p.who === x.who) || P.find(p => !p.own && !p.who) || null; }
  /** list: Buchungen eines Monats → [{ p, c: Betrag, used, left, fixed: nicht abgezogene feste Posten, X: abgezogene Buchungen }] */
  function month(list, P, ym) {
    const R = P.map(p => ({ p, c: amount(p, ym), used: 0, fixed: 0, X: [] }));
    list.forEach(x => { const p = of(x, P), r = R.find(y => y.p === p); if (!r) return; if ((x.bi || x.goal) && !p.fix && x.pt !== p.id) { r.fixed += x.c; return; } r.used += x.c; r.X.push(x); });
    R.forEach(r => { r.left = r.c == null ? null : r.c - r.used; }); return R;
  }
  return { amount, set, of, month };
})();
if (typeof module === "object" && module.exports) module.exports = TOPF;

if (typeof document !== "undefined") {
window.POTS = (() => {
  const bare = p => { const o = Object.assign({}, p); delete o.id; delete o.neu; return o; }, now = () => today().slice(0, 7);
  /** Gemeinsam, jede Person und die selbst angelegten. Die ersten gibt es immer, gespeichert werden sie mit fester Kennung erst, wenn jemand sie ändert. */
  function list() {
    const A = all("cfg").filter(x => x.pt), fix = (who, id) => A.find(p => !p.own && (p.who || null) === who) || { id, pt: 1, who, neu: 1 };
    return [fix(null, "pt-g")].concat(adults().map(p => fix(p.id, "pt-" + p.id)), A.filter(p => p.own).sort((a, b) => (a.at || 0) - (b.at || 0)));
  }
  const name = p => p.own ? p.n : wname(p.who), own = () => list().filter(p => p.own), rows = ym => TOPF.month(L.money(context(), ym).list, list(), ym);
  const rest = (r, past) => r.c == null ? E(r.used) + " ausgegeben" : r.left < 0 ? E(-r.left) + " im Minus" : past ? E(r.left) + " übrig geblieben" : "noch " + E(r.left);
  const bar = r => r.c ? `<div class="bar"><i class="${r.left < 0 ? "over" : ""}" style="width:${Math.max(0, Math.min(100, Math.round(r.used / r.c * 100)))}%"></i></div>` : "";
  /** Abschnitt auf der Seite „Geld und Budget“. w: Filter nach Person */
  function html(ym, w) {
    const R = rows(ym).filter(r => r.p.own || !w || (w === "g" ? !r.p.who : r.p.who === w)), on = R.some(r => r.c != null), past = ym < now();
    return `<h2>Monatsbeträge</h2>${on ? R.map(r => `<button class="fr" data-topf="${esc(r.p.id)}"><b>${esc(name(r.p))}</b><span class="${r.left != null && r.left < 0 ? "late" : "mute"}">${rest(r, past)}</span><small class="mute">${r.c == null ? "Kein Betrag festgelegt" : E(r.used) + " von " + E(r.c)}</small><span></span>${bar(r)}</button>`).join("") : `<p class="empty">Leg fest, wie viel im ${esc(mName(ym))} gemeinsam und für jede Person da ist. Dann siehst du immer, was übrig ist.</p>`}<div class="row"><button class="btn${on ? "" : " main"}" id="tpf">Beträge festlegen</button></div>`;
  }
  const bind = (v, ym) => { v.querySelectorAll("[data-topf]").forEach(b => { b.onclick = () => one(b.dataset.topf, ym); }); if ($("tpf")) $("tpf").onclick = () => plan(ym); };
  const scope = ym => { const t = esc(mName(ym)); return `<label class="f">Gilt<select name="only">${opts([["", "ab " + t + ", auch danach"], ["1", "nur im " + t]], ym < now() ? "1" : "")}</select></label>`; };
  /** Leeres Feld: kein Betrag. undefined: nicht lesbar */
  const read = s => { if (!s.trim()) return null; const c = L.cents(s); return c == null || c < 0 ? undefined : c; }, wrong = n => { toast("Den Betrag bei „" + n + "“ kann ich nicht lesen"); return false; };
  const op = p => ({ id: p.id, type: "cfg", data: bare(p) });

  /** Alle Beträge eines Monats auf einmal */
  function plan(ym) {
    const P = list(), A = P.map(p => TOPF.amount(p, ym)); let n = 0;
    const neu = i => `<div class="two"><label class="f">Name<input type="text" name="nn${i}" maxlength="40" autocomplete="off" placeholder="z. B. Urlaubskasse"></label>${amountField("nc" + i, null, "Betrag in Euro", true)}</div>`;
    form("Beträge für " + mName(ym), `<p class="mute">Leer heißt ohne Betrag. Ausgaben zählen bei der Person, der sie gehören, oder bei „Gemeinsam“.</p>${P.map((p, i) => amountField("a" + i, A[i], esc(name(p)), true)).join("")}<h3>Weitere Beträge</h3><p class="mute">Zum Beispiel für ein Hobby oder eine Feier. Welche Ausgabe dazugehört, wählst du beim Eintragen.</p><div id="tpn">${neu(0)}</div><div class="row"><button type="button" class="btn small" id="tpm">Noch einer</button></div>${scope(ym)}`, d => {
      const ops = [], used = P.map(p => L.fold(name(p))), only = d.only === "1";
      for (let i = 0; i < P.length; i++) { const c = read(d["a" + i]); if (c === undefined) return wrong(name(P[i])); if (c !== A[i]) ops.push(op(TOPF.set(P[i], ym, c, only))); }
      for (let i = 0; i <= n; i++) { const t = d["nn" + i].trim(), c = read(d["nc" + i]); if (!t && c === null) continue; if (!t) { toast("Wie soll der weitere Betrag heißen?"); return false; } if (c === undefined) return wrong(t); if (used.includes(L.fold(t))) { toast("„" + t + "“ gibt es schon"); return false; } used.push(L.fold(t)); ops.push(op(TOPF.set({ id: uid(), pt: 1, own: 1, n: t, who: null, at: Date.now() + i }, ym, c, only))); }
      if (ops.length) putMany(ops);
    });
    $("tpm").onclick = () => { n++; $("tpn").insertAdjacentHTML("beforeend", neu(n)); $("ff").elements["nn" + n].focus(); };
  }
  /** Ein Betrag: was davon abging, und was sich daran ändern lässt */
  function one(id, ym) {
    const r = rows(ym).find(x => x.p.id === id); if (!r) return; const p = r.p, past = ym < now();
    sheet(`<h2>${esc(name(p))}, ${esc(mName(ym))}</h2><div class="big${r.left != null && r.left < 0 ? " late" : ""}">${E(r.c == null ? r.used : Math.abs(r.left))}<small> ${r.c == null ? "ausgegeben" : r.left < 0 ? "im Minus" : past ? "übrig geblieben" : "noch übrig"}</small></div>${r.c == null ? "" : `<p>${E(r.used)} von ${E(r.c)} ausgegeben</p>`}
      <form id="tp1">${p.own ? `<label class="f">Name<input type="text" name="n" required maxlength="40" value="${esc(p.n)}"></label>` : ""}${amountField("c", r.c, "Betrag im Monat", true)}${scope(ym)}<label class="c"><input type="checkbox" name="fix"${p.fix ? " checked" : ""}> <span>Auch feste Posten und Sparbeträge abziehen<small>${r.fixed ? "Bisher nicht abgezogen: " + E(r.fixed) : "Zum Beispiel Miete, Strom und Abos"}</small></span></label>
      <h3>Abgezogen</h3>${r.X.length ? `<ul class="list">${r.X.map(x => `<li><button type="button" class="body" data-tx="${esc(x.id)}">${esc(x.t || x.cat)}<small>${esc([L.wdm(x.d), x.cat, (x.tags || []).join(", ")].filter(Boolean).join(" · "))}</small></button><b class="amt">${E(x.c)}</b></li>`).join("")}</ul>` : '<p class="empty">Noch nichts.</p>'}
      ${p.own ? '<div class="row"><button type="button" class="btn bad" id="tpd">Diesen Betrag löschen</button></div>' : ""}<div class="row stick"><button type="button" class="btn" data-x>Schließen</button><button class="btn main">Speichern</button></div></form>`, s => {
      s.querySelectorAll("[data-tx]").forEach(b => { b.onclick = () => spendSheet(get(b.dataset.tx)); });
      if ($("tpd")) $("tpd").onclick = () => { if (!confirm("„" + p.n + "“ für alle Monate löschen? Die Ausgaben bleiben und zählen wieder bei der Person oder bei „Gemeinsam“.")) return; closeSheet(); del(p.id); toast("Gelöscht"); };
      $("tp1").onsubmit = e => {
        e.preventDefault(); const d = fd(e.target), c = read(d.c), n = p.own ? d.n.trim() : ""; if (c === undefined) return wrong(name(p)); if (p.own && list().some(x => x.id !== p.id && L.fold(name(x)) === L.fold(n))) return toast("„" + n + "“ gibt es schon");
        let o = c === r.c ? Object.assign({}, p) : TOPF.set(p, ym, c, d.only === "1"); o.fix = e.target.elements.fix.checked ? 1 : null; if (p.own) o.n = n; closeSheet(); if (JSON.stringify(bare(o)) !== JSON.stringify(Object.assign(bare(p), { fix: p.fix || null }))) { putMany([op(o)]); toast("Gespeichert"); }
      };
    });
  }
  /** Auswahl in Eingabemasken, nur wenn es selbst angelegte Beträge gibt */
  const field = x => { const O = own(); return O.length ? `<label class="f">Vom Monatsbetrag abziehen<select name="pt">${opts([["", "wie bei der Person"]].concat(O.map(p => [p.id, p.n])), O.some(p => p.id === x.pt) ? x.pt : "")}</select></label>` : ""; };
  const readF = d => d.pt == null ? {} : { pt: d.pt || null };
  /** Ein Tipp statt zwei Felder: Gemeinsam, eine Person oder ein eigener Betrag. Werte "g", "w:…" und "p:…" */
  const choices = inc => [["g", "Gemeinsam"]].concat(adults().map(p => ["w:" + p.id, p.name]), inc ? [] : own().map(p => ["p:" + p.id, p.n]));
  const keyOf = x => x.pt && own().some(p => p.id === x.pt) ? "p:" + x.pt : x.who && adults().some(p => p.id === x.who) ? "w:" + x.who : "g";
  const apply = (x, k) => Object.assign(x, k === "g" ? { who: null, pt: null } : k.startsWith("w:") ? { who: k.slice(2), pt: null } : { pt: k.slice(2) });
  /** Was nach dieser Ausgabe übrig ist, für die Meldung nach dem Eintragen */
  const after = x => { const ym = x.d.slice(0, 7), P = list(), p = TOPF.of(x, P), r = p && rows(ym).find(y => y.p.id === p.id); return r && r.c != null ? name(r.p) + ": " + rest(r, ym < now()) : ""; };
  /** Hinweise für „Heute“: gemeinsame, eigene und selbst angelegte Beträge, nicht die der anderen Person */
  const hints = () => rows(now()).filter(r => r.c > 0 && r.used >= r.c * .9 && (!r.p.who || r.p.who === S.me)).map(r => ({ k: "money", pr: r.left < 0 ? 6 : 5, title: "Monatsbetrag „" + name(r.p) + "“ ist " + (r.left < 0 ? "im Minus" : r.left ? "fast aufgebraucht" : "aufgebraucht"), text: E(r.used) + " von " + E(r.c) + " in diesem Monat." }));
  return { list, name, own, rows, html, bind, field, read: readF, choices, keyOf, apply, after, hints };
})();
}
