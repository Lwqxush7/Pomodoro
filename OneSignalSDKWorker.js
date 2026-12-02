importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");

const CACHE_NAME = "odak-shell-v6";
const BASE_PATH = new URL("./", self.location).pathname;
const INDEX_PATH = new URL("./index.html", self.location).pathname;
const CORE_PATH = new URL("./lib/odak-core.js", self.location).pathname;
const SHELL_ASSETS = [
  BASE_PATH,
  INDEX_PATH,
  CORE_PATH,
  new URL("./manifest.json", self.location).pathname,
  new URL("./logo.png", self.location).pathname,
  new URL("./icon-512.png", self.location).pathname
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(SHELL_ASSETS.map((asset) => cache.add(asset)))
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Network-first for HTML/navigation and app JS (lib/odak-core.js) so code stays version-matched
  if (req.mode === "navigate" || url.pathname === BASE_PATH || url.pathname === INDEX_PATH || url.pathname === CORE_PATH) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(url.pathname, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req)
            .then((r) => r || caches.match(url.pathname))
            .then((r) => r || (req.mode === "navigate" ? caches.match(INDEX_PATH) : null))
            .then((r) => r || (req.mode === "navigate" ? caches.match(BASE_PATH) : null))
        )
    );
    return;
  }

  // Stale-while-revalidate for local static icons/manifest
  if (SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
  }
});
