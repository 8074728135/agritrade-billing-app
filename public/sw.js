const CACHE_VERSION = "agritrade-v1";
const SHELL_ASSETS = [
  "/",
  "/billing",
  "/catalogue",
  "/customers",
  "/invoices",
  "/stock",
  "/reports",
  "/compare",
  "/portal",
  "/login",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/fonts/NotoSans-Regular.ttf",
  "/fonts/NotoSansTamil-Regular.ttf",
  "/fonts/NotoSansTelugu-Regular.ttf",
  "/fonts/NotoSansDevanagari-Regular.ttf",
  "/fonts/JetBrainsMono-Regular.ttf"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for static fonts, icons, and _next/static assets
  if (
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/_next/static/")
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          const clone = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, clone));
          return res;
        });
      }),
    );
    return;
  }

  if (
    url.pathname.startsWith("/api/realtime") ||
    url.pathname.startsWith("/api/auth/") ||
    url.pathname.startsWith("/api/customer/auth/")
  ) {
    return;
  }

  // Network-first with cache fallback for catalogue/customers/seller GET APIs and app pages
  if (
    url.pathname.startsWith("/api/products") ||
    url.pathname.startsWith("/api/customers") ||
    url.pathname.startsWith("/api/seller/profile") ||
    url.pathname.startsWith("/api/portal/overview") ||
    req.mode === "navigate"
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !res.redirected) {
            const clone = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match("/billing"))),
    );
  }
});
