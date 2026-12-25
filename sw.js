/* 서비스워커: 앱 파일은 바로 저장. 사진·소리·지도는 app.js 가 it27-media 에 저장하고 여기서 꺼내 준다. 저장 구역 밖 지도는 본 것만 저장 */
importScripts("data/precache.js?v=04357ef521"); // v 는 build_data.py 가 버전으로 바꿈 (브라우저가 예전 목록을 쓰지 않게)
const APP = "it27-app-" + self.PRECACHE_VERSION;
const MEDIA = "it27-media", TILES = "it27-tiles2";
const TILE_MAX = 600;

self.addEventListener("install", (e) => {
  // cache:"reload" = 브라우저 임시저장본이 아니라 서버의 새 파일을 받는다
  e.waitUntil((async () => {
    const c = await caches.open(APP);
    await c.addAll(self.PRECACHE.map((u) => new Request(u, { cache: "reload" })));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if ((k.startsWith("it27-app-") && k !== APP) || k === "it27-tiles") await caches.delete(k);
    await self.clients.claim();
    tellReady();
  })());
});

async function tellReady() {
  const ok = await caches.has(APP);
  for (const c of await self.clients.matchAll()) c.postMessage({ type: ok ? "ready" : "notready", version: self.PRECACHE_VERSION });
}

self.addEventListener("message", (e) => {
  if (e.data === "skip") self.skipWaiting();
  if (e.data === "status") tellReady();
});

// 아이폰(사파리)은 오디오를 조각으로 요청하므로 저장본을 잘라서 206 으로 응답
async function partial(req, full) {
  const buf = await full.arrayBuffer(), size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range")) || [];
  let start = m[1] ? +m[1] : 0, end = m[2] ? +m[2] : size - 1;
  if (!m[1] && m[2]) { start = Math.max(0, size - +m[2]); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: {
    "Content-Type": full.headers.get("Content-Type") || "audio/mpeg",
    "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
}

async function trimTiles() {
  const c = await caches.open(TILES); const keys = await c.keys();
  for (let i = 0; i < keys.length - TILE_MAX; i++) await c.delete(keys[i]);
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // 지도 타일: 저장본 우선, 없으면 받아서 저장
  if (url.hostname.endsWith("tiles.openfreemap.org")) {
    e.respondWith((async () => {
      const c = await caches.open(TILES);
      const hit = await c.match(e.request);
      if (hit) return hit;
      try {
        const r = await fetch(e.request);
        if (r.ok) { c.put(e.request, r.clone()); trimTiles(); }
        return r;
      } catch (err) { return new Response("", { status: 504 }); }
    })());
    return;
  }
  // 앱 파일: 저장본 우선 (오프라인 동작)
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      if (url.searchParams.has("h")) return fetch(e.request);                 // 저장용 요청은 그대로 서버로
      const rel = decodeURIComponent(url.href.slice(self.registration.scope.length).split(/[?#]/)[0]), m = self.MEDIA[rel];
      const hit = m ? await (await caches.open(MEDIA)).match(new URL(`${rel}?h=${m[0]}`, self.registration.scope).href)
        : await (await caches.open(APP)).match(e.request.url, { ignoreSearch: true });
      if (hit) return e.request.headers.has("range") ? partial(e.request, hit) : hit;
      try { return await fetch(e.request); }
      catch (err) { return (e.request.mode === "navigate" && await caches.match("./")) || new Response("오프라인", { status: 503 }); }
    })());
  }
});
