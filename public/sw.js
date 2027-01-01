const version = "fieldmark-demo-v6";
const files = [
  "./",
  "index.html",
  "app.js",
  "style.css",
  "math.mjs",
  "past.mjs",
  "courses.mjs",
  "domain.mjs",
  "store.mjs",
  "service.mjs",
  "week.mjs",
  "192.png",
  "512.png",
  "app.webmanifest",
];
const shell = new Set(files.map((f) => new URL(f, self.location).href));
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) =>
        c.addAll(
          files.map(
            (f) => new Request(new URL(f, self.location), { cache: "reload" }),
          ),
        ),
      ),
  );
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("fieldmark-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => clients.claim()),
  );
self.onfetch = (e) => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  if (
    e.request.mode === "navigate" &&
    [...u.searchParams.keys()].every((k) =>
      ["source", "utm_source", "utm_campaign", "utm_medium"].includes(k),
    )
  )
    u.search = "";
  if (!shell.has(u.href)) return;
  e.respondWith(
    caches
      .open(version)
      .then((c) => c.match(u.href))
      .then((hit) => hit || fetch(e.request)),
  );
};
