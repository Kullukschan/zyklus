"use strict";
/* Verbindet die Claude-App am Computer mit dem Google-Teil der Familien-App.
   Claude spricht über die Standardein- und -ausgabe (MCP, eine JSON-Nachricht je Zeile), weitergegeben wird per HTTPS an Google.
   Nötig, weil Google jede Antwort über eine zweite Adresse umleitet und claude.ai das nicht mitmacht.
   Die Daten gehen nur zwischen diesem Computer, Google und Claude hin und her. Hier wird nichts gespeichert oder protokolliert. */
const TOOLS = require("./werkzeuge.json"), VERSION = require("./manifest.json").version;
const SETUP = "Öffne in der Claude-App Einstellungen, Erweiterungen, Familie und füge dort die Adresse ein, die in der Familien-App unter Mehr, Claude steht.";
class Hint extends Error { } // Text, der so bei Claude erscheinen darf

function address() {
  let u; try { u = new URL(String(process.env.FAMILIE_ADRESSE || "").trim()); } catch (e) { throw new Hint("Die Adresse zur Familien-App fehlt oder ist unvollständig. " + SETUP); }
  const test = process.env.FAMILIE_TEST === "1" && u.hostname === "localhost";
  if (!test && (u.protocol !== "https:" || u.host !== "script.google.com" || !/^\/(a\/)?macros\/.+\/exec$/.test(u.pathname)) || !u.searchParams.get("claude")) throw new Hint("Das ist nicht die Adresse für Claude. Sie beginnt mit https://script.google.com/ und endet auf ?claude= und einen langen Schlüssel. " + SETUP);
  return u;
}
async function google(msg) {
  const u = address(); let r, t;
  try { r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(msg), redirect: "follow", signal: AbortSignal.timeout(90000) }); t = await r.text(); }
  catch (e) { throw new Hint(e.name === "TimeoutError" ? "Google hat nach 90 Sekunden nicht geantwortet. Ob etwas eingetragen wurde, zeigt die Übersicht." : "Google ist gerade nicht erreichbar. Besteht eine Internetverbindung?"); }
  let j; try { j = JSON.parse(t); } catch (e) { throw new Hint(r.status === 404 ? "Unter dieser Adresse gibt es keinen Google-Teil mehr. " + SETUP : "Google hat statt Daten eine Webseite geschickt. Prüfe in Apps Script unter „Bereitstellungen verwalten“, ob der Zugriff auf „Jeder“ steht."); }
  if (j && j.error && j.error.code === -32001) throw new Hint("Der Schlüssel in der Adresse stimmt nicht mehr. " + SETUP);
  return j;
}
async function answer(m) {
  const ok = result => ({ jsonrpc: "2.0", id: m.id, result });
  if (m.method === "initialize") { const v = m.params && m.params.protocolVersion; return ok({ protocolVersion: /^202[4-9]-\d\d-\d\d$/.test(v) ? v : "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "Familie", version: VERSION }, instructions: "Kalender, Essensplan, Einkaufsliste, To-dos und Haushalt einer Familie. Antworte auf Deutsch." }); }
  if (m.method === "ping") return ok({});
  // Ist Google gerade nicht erreichbar, bleiben die mitgelieferten Werkzeuge sichtbar, und ein Aufruf sagt dann, was fehlt
  if (m.method === "tools/list") { try { const j = await google(m); if (j && j.result && Array.isArray(j.result.tools)) return ok(j.result); } catch (e) { /* unten */ } return ok({ tools: TOOLS }); }
  if (m.method === "tools/call") { try { const j = await google(m); if (j && (j.result || j.error)) return Object.assign({}, j, { id: m.id }); throw new Hint("Google hat eine unerwartete Antwort geschickt."); } catch (e) { return ok({ content: [{ type: "text", text: e instanceof Hint ? e.message : "Das hat nicht geklappt." }], isError: true }); } }
  return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Unbekannte Methode" } };
}
const send = o => process.stdout.write(JSON.stringify(o) + "\n");
let open = 0, ended = false; const leave = () => { if (ended && !open) process.exit(0); };
require("readline").createInterface({ input: process.stdin }).on("line", l => {
  if (!l.trim()) return; let m; try { m = JSON.parse(l); } catch (e) { return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Nicht lesbar" } }); }
  if (!m || typeof m !== "object" || m.id == null || !m.method) return; // Benachrichtigungen brauchen keine Antwort
  open++; answer(m).then(send).finally(() => { open--; leave(); });
}).on("close", () => { ended = true; leave(); });
