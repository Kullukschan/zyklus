/* Start: gespeicherten Stand laden, anzeigen und regelmäßig abgleichen. */
"use strict";
load();
if (location.hash === "#demo") startDemo(); else render();
if (BG) HEALTH.bg().then(ZEIT.collect).then(() => S.conn && S.me ? sync() : null).catch(() => { }).then(() => ALBUM.tick(25000)).then(() => { REMIND.push(); NATIVE.bgDone(); });
else {
window.__onResume = () => { quiet(() => { movePlaces(); FAHR.push(); render(); }); UPD.look(); SCAN.resume(); if (window.HEALTH) HEALTH.resume(); ZEIT.tick().then(() => sync()); if (NATIVE && NATIVE.takeGo) { const g = NATIVE.takeGo(); if (g) REMIND.open(g); } };
/** Die App liegt im Hintergrund, und das Handy möchte Neues von den anderen Geräten holen */
window.__bg = () => HEALTH.bg().then(ZEIT.collect).then(() => sync()).then(() => { REMIND.push(); FAHR.push(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") window.__onResume(); });
window.addEventListener("online", () => syncSoon(500));
setInterval(() => { if (document.visibilityState === "visible" && $("modal").classList.contains("hidden") && !WACH.busy()) sync(); }, 45000);
quiet(() => { movePlaces(); FAHR.push(); }); UPD.look(); setInterval(UPD.look, 36e5); followPeople(); BACKUP.start().then(ALBUM.start); sync(); if (window.HEALTH) HEALTH.resume(); geoPush(); REMIND.soon(); setInterval(REMIND.tick, 20000); ZEIT.tick(); setInterval(() => { if (document.visibilityState === "visible") ZEIT.tick(); }, 3e5); if (NATIVE && NATIVE.takeGo) { const g = NATIVE.takeGo(); if (g) REMIND.open(g); }
if (!NATIVE && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => { });
}
