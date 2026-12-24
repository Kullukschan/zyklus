/* Start: gespeicherten Stand laden, anzeigen und regelmäßig abgleichen. */
"use strict";
load();
if (location.hash === "#demo") startDemo(); else render();
window.__onResume = () => { render(); SCAN.resume(); if (window.HEALTH) HEALTH.resume(); sync(); };
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") window.__onResume(); });
window.addEventListener("online", () => syncSoon(500));
setInterval(() => { if (document.visibilityState === "visible" && $("modal").classList.contains("hidden")) sync(); }, 45000);
followPeople(); BACKUP.start(); sync(); if (window.HEALTH) HEALTH.resume(); geoPush();
if (!NATIVE && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => { });
