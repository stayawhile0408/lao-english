// Lets the app work offline once it has been opened. Bump VERSION after changing files.
const VERSION = "v13";
// Pictures and voice clips almost never change once made, so they are kept in their own cache
// that is not thrown away when the app is updated. When they do all change (a new voice, a new
// picture style), raise the number here and every phone fetches them again.
const MEDIA = "media-3";
const FILES = ["./", "index.html", "style.css", "app.js", "pictures.js", "art.js", "course/en.js", "lang/lo.js", "audio/clips.js", "manifest.json", "icons/favicon.png", "icons/icon-192.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== MEDIA).map(k => caches.delete(k))))));

// A sound player often asks for "bytes 0 to the end" of a file instead of the whole file.
// When the whole file is already saved, cut out the piece it asked for.
async function piece(request, saved) {
  const m = /bytes=(\d+)-(\d*)/.exec(request.headers.get("range") || "");
  if (!m) return saved;
  const all = await saved.arrayBuffer();
  const from = +m[1], to = m[2] ? Math.min(+m[2], all.byteLength - 1) : all.byteLength - 1;
  return new Response(all.slice(from, to + 1), { status: 206, statusText: "Partial Content", headers: {
    "Content-Type": saved.headers.get("Content-Type") || "audio/mpeg",
    "Content-Range": `bytes ${from}-${to}/${all.byteLength}`, "Content-Length": String(to - from + 1), "Accept-Ranges": "bytes" } });
}

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = e.request.url;
  const media = /\/(pics|audio)\/[^/]+\.(svg|webp|mp3)$/.test(new URL(url).pathname);
  const keep = r => {
    // Save whole, good answers only (not a piece of a sound file). "opaque" is how fonts from another site arrive.
    if (r.status === 200 || r.type === "opaque") { const copy = r.clone(); caches.open(media ? MEDIA : VERSION).then(c => c.put(url, copy)); }
    return r;
  };
  // Pictures and sounds: use the saved copy if there is one. Everything else: the newest from the internet, the saved copy when offline.
  e.respondWith(media
    ? caches.match(url).then(hit => hit ? piece(e.request, hit) : fetch(e.request).then(keep))
    : fetch(e.request).then(keep).catch(() => caches.match(url)));
});
