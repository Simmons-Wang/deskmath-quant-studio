const SHELL_CACHE = "deskmath-shell-v1";
const ASSET_CACHE = "deskmath-assets-v1";
const CORE_SHELL_URLS = [
  "/",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
];

function extractNextStaticUrls(htmlText) {
  const matches = htmlText.match(/\/_next\/static\/[^"'\s<>)]+/g);
  if (!matches) return [];
  const unique = [];
  const seen = new Set();
  for (const raw of matches) {
    const clean = raw.replace(/\\u0026/g, "&");
    if (!seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  }
  return unique;
}

async function warmStaticUrls(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  const cache = await caches.open(ASSET_CACHE);
  await Promise.all(
    urls.map(async (rawUrl) => {
      try {
        const parsed = new URL(rawUrl, self.location.origin);
        if (parsed.origin !== self.location.origin) return;
        if (!parsed.pathname.startsWith("/_next/static/")) return;
        const existing = await cache.match(parsed.href);
        if (existing) return;
        const res = await fetch(parsed.href, { credentials: "same-origin" });
        if (res.ok && res.status === 200) {
          await cache.put(parsed.href, res);
        }
      } catch {
        // ignore individual asset warm failure
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(SHELL_CACHE);
      let shellHtml = "";
      await Promise.all(
        CORE_SHELL_URLS.map(async (url) => {
          try {
            const req =
              url === "/"
                ? new Request(url, { cache: "reload", credentials: "same-origin" })
                : new Request(url, { credentials: "same-origin" });
            const res = await fetch(req);
            if (res.ok && res.status === 200) {
              if (url === "/") {
                shellHtml = await res.clone().text();
              }
              await shellCache.put(url, res);
            }
          } catch {
            // ignore individual precache miss during install
          }
        }),
      );
      if (shellHtml) {
        await warmStaticUrls(extractNextStaticUrls(shellHtml));
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "SKIP_WAITING") {
    void self.skipWaiting();
    return;
  }
  if (data.type === "WARM_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(warmStaticUrls(data.urls));
  }
});

async function handleNavigation(request) {
  const shellCache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok && res.status === 200) {
      const clonedForCache = res.clone();
      const clonedForScan = res.clone();
      await shellCache.put("/", clonedForCache);
      void clonedForScan
        .text()
        .then((html) => warmStaticUrls(extractNextStaticUrls(html)))
        .catch(() => {});
    }
    return res;
  } catch {
    const cached = (await shellCache.match("/")) || (await caches.match(request));
    if (cached) return cached;
    return new Response("Offline — open DeskMath once online to cache it.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function handleImmutableAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok && res.status === 200) {
    await cache.put(request, res.clone());
  }
  return res;
}

async function handleShellAsset(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then(async (res) => {
      if (res.ok && res.status === 200) {
        await cache.put(request, res.clone());
      }
      return res;
    })
    .catch(() => null);

  if (cached) {
    void networkPromise;
    return cached;
  }
  const networkRes = await networkPromise;
  if (networkRes) return networkRes;
  return new Response("", { status: 504 });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  if (request.mode === "navigate" || url.pathname === "/") {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(handleImmutableAsset(request));
    return;
  }

  event.respondWith(handleShellAsset(request));
});
