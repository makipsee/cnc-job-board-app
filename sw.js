/* Keeps the app working without a connection. Bump VERSION when you replace the files. */
var VERSION = "cnc-job-board-v28";
var SHELL = [
  "./", "index.html", "style.css", "app.js", "parser.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png",
  "vendor/JsBarcode.all.min.js", "vendor/qrcode.js", "qr.js", "shared.js", "back.js",
  "vendor/firebase-app-compat.js", "vendor/firebase-auth-compat.js", "vendor/firebase-firestore-compat.js", "vendor/tesseract.min.js", "vendor/worker.min.js",
  "vendor/lang/eng.traineddata.gz",
  "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-latin-400-normal.woff2",
  "fonts/barlow-latin-600-normal.woff2", "fonts/ibm-plex-mono-latin-500-normal.woff2",
  "fonts/ibm-plex-mono-latin-600-normal.woff2"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: "reload" }); })); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    // The CNC apps share one web address, so only this app's own old copies are removed.
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION && k.indexOf("cnc-job-board-v") === 0; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === "basic") {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
