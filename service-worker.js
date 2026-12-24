// service-worker.js
// Saves all files of the app on the phone, so it opens without internet.
//
// IMPORTANT: when you change any file of the app, change VERSION too.
// Phones only fetch the new files when this file is different.

const VERSION = "markscan-3";

const FILES = [
  "./",
  "index.html",
  "style.css",
  "js/app.js",
  "js/camera.js",
  "js/checks.js",
  "js/confirm.js",
  "lib/digit-model.bin",
  "js/digit-model.js",
  "js/guide.js",
  "js/reader.js",
  "js/roster.js",
  "js/storage.js",
  "js/template-editor.js",
  "js/templates.js",
  "template.json",
  "manifest.json",
  "docs/quiz-front-page.pdf",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "lib/tesseract.min.js",
  "lib/worker.min.js",
  "lib/tesseract-core-simd-lstm.wasm.js",
  "lib/eng.traineddata.gz",
  "lib/xlsx.mini.min.js",
];

self.addEventListener("install", function (event) {
  // "reload" skips the browser's own cache, so we never store an old copy.
  const requests = FILES.map((file) => new Request(file, { cache: "reload" }));
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(requests))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(deleteOldFiles().then(() => self.clients.claim()));
});

// Only touch our own caches: other apps on the same address may have theirs.
async function deleteOldFiles() {
  for (const name of await caches.keys()) {
    if (name.startsWith("markscan-") && name !== VERSION) {
      await caches.delete(name);
    }
  }
}

self.addEventListener("fetch", function (event) {
  const isOurs = new URL(event.request.url).origin === self.location.origin;
  if (!isOurs) {
    event.respondWith(Response.error()); // the app never talks to other websites
    return;
  }
  event.respondWith(answer(event.request));
});

async function answer(request) {
  const cache = await caches.open(VERSION);
  const saved = await cache.match(request, { ignoreSearch: true });
  return saved || fetch(request);
}
