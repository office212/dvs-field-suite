/* DVS Field Suite service worker.
   - Precache the app shell on install. One missing file no longer fails the
     whole install: each file is cached on its own.
   - A new version waits until the app asks it to take over (SKIP_WAITING),
     so a job in progress is never reloaded under the user.
   - Navigations: network-first (with navigation preload where supported),
     cache fallback, so the app opens with no signal.
   - Hashed build files (/assets/): cache-first (they never change).
   - Everything else (manifest, icons, ...): stale-while-revalidate.
   - Share target: a file or text shared to the installed app (Android share
     sheet) is posted here, kept in a small cache and handed to the app.
   - Tapping an appointment notification focuses the open app (or opens it). */
const CACHE = "dvs-field-suite-v7-2";
const SHARE_CACHE = "dvs-share";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon.png",
  "./brand/logo.webp",
  "./brand/logo-dark.webp",
  "./brand/mark.webp",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined))),
    ),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "GET_VERSION" && event.ports && event.ports[0]) event.ports[0].postMessage({ version: CACHE });
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== SHARE_CACHE).map((key) => caches.delete(key))))
      .then(() => (self.registration.navigationPreload ? self.registration.navigationPreload.enable().catch(() => undefined) : undefined))
      .then(() => self.clients.claim()),
  );
});

function store(request, response) {
  if (response && response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}

/** Keep what was shared, then open the app on ?share=1 to pick it up. */
async function takeShare(request) {
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    const file = form.getAll("files").find((item) => item && typeof item === "object" && "name" in item);
    const meta = {
      title: form.get("title") || undefined,
      text: form.get("text") || undefined,
      url: form.get("url") || undefined,
      fileName: file ? file.name : undefined,
    };
    if (file) await cache.put("./__share/file", new Response(file, { headers: { "Content-Type": file.type || "application/octet-stream" } }));
    await cache.put("./__share/meta", new Response(JSON.stringify(meta), { headers: { "Content-Type": "application/json" } }));
  } catch (error) {
    /* nothing usable was shared; still open the app */
  }
  return Response.redirect("./?share=1", 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === "POST" && url.pathname.endsWith("/share-target")) {
    event.respondWith(takeShare(request));
    return;
  }
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preloaded = event.preloadResponse ? await event.preloadResponse : undefined;
          const response = preloaded || (await fetch(request));
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return response;
        } catch (error) {
          const hit = (await caches.match("./index.html", { ignoreSearch: true })) || (await caches.match("./", { ignoreSearch: true }));
          return hit || new Response("<h1>Offline</h1><p>Open DVS Field Suite once with a signal to install it.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
        }
      })(),
    );
    return;
  }

  if (url.pathname.includes("/assets/")) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then((hit) => hit || fetch(request).then((r) => store(request, r))),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => {
      const fresh = fetch(request)
        .then((r) => store(request, r))
        .catch(() => hit || Response.error());
      if (hit) {
        // Refresh in the background without holding up the cached answer.
        event.waitUntil(fresh.then(() => undefined, () => undefined));
        return hit;
      }
      return fresh;
    }),
  );
});

/* Appointment heads-up notifications: tapping one brings the app forward. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => "focus" in client);
      if (open) return open.focus();
      return self.clients.openWindow ? self.clients.openWindow("./?screen=schedule") : undefined;
    }),
  );
});
