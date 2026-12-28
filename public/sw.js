/* Bible Year service worker: offline shell + daily reminder notifications. */
/* CACHE_VERSION */ const CACHE_VERSION = "dev";
const CACHE_NAME = `bible-year-${CACHE_VERSION}`;

function basePath() {
  return self.location.pathname.replace(/\/sw\.js$/, "") || "";
}

function withBase(path) {
  const base = basePath();
  if (!path.startsWith("/")) return `${base}/${path}`;
  return `${base}${path}`;
}

function shellUrls() {
  return [
    withBase("/"),
    withBase("/index.html"),
    withBase("/manifest.webmanifest"),
    withBase("/favicon.ico"),
    withBase("/icon-192.png"),
    withBase("/icon-512.png"),
    withBase("/icon-512-maskable.png"),
    withBase("/apple-touch-icon.png"),
  ];
}

/* PRECACHE_URLS_START */
const PRECACHE_URLS = [];
/* PRECACHE_URLS_END */

function precacheList() {
  return [...new Set([...shellUrls(), ...PRECACHE_URLS])];
}

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    precacheList().map((url) =>
      cache.add(url).catch(() => undefined),
    ),
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })
    .catch(() => undefined);
  return cached || (await network) || Response.error();
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => undefined);
      cache.put(withBase("/"), response.clone()).catch(() => undefined);
      cache.put(withBase("/index.html"), response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    return (
      (await cache.match(request)) ||
      (await cache.match(withBase("/"))) ||
      (await cache.match(withBase("/index.html"))) ||
      Response.error()
    );
  }
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("bible-year-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const base = basePath();
  if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});

function todayUrl() {
  return `${withBase("/")}?view=today`;
}

function resolveAppUrl(url) {
  try {
    return new URL(url || todayUrl(), self.location.origin + withBase("/")).href;
  } catch {
    return new URL(todayUrl(), self.location.origin).href;
  }
}

self.addEventListener("push", (event) => {
  let payload = {
    title: "Bible Year",
    body: "Today’s reading is ready.",
    url: todayUrl(),
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    try {
      const text = event.data ? event.data.text() : "";
      if (text) payload.body = text;
    } catch {
      // Keep the default reminder text.
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || "Bible Year", {
      body: payload.body || "Today’s reading is ready.",
      icon: withBase("/icon-192.png"),
      badge: withBase("/icon-192.png"),
      data: { url: resolveAppUrl(payload.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = resolveAppUrl(event.notification.data?.url);

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const base = basePath();
      for (const client of windowClients) {
        const clientUrl = new URL(client.url);
        const inScope =
          clientUrl.origin === self.location.origin &&
          (base === "" ||
            clientUrl.pathname === base ||
            clientUrl.pathname.startsWith(`${base}/`));
        if (!inScope) continue;
        if ("focus" in client) await client.focus();
        client.postMessage({ type: "OPEN_TODAY" });
        if ("navigate" in client) {
          try {
            await client.navigate(target);
          } catch {
            // Focusing the open app is enough if navigation is blocked.
          }
        }
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
