/* 중개사 대출비서 서비스 워커
 * 전략: 네트워크 우선(network-first).
 *  - 온라인일 때는 항상 서버의 최신 파일을 받아 금리·계산기 수정이 즉시 반영됩니다.
 *  - 오프라인이거나 통신이 실패했을 때만 캐시본으로 화면을 띄웁니다.
 *  - 외부 도메인(GA4 등) 요청은 가로채지 않고 브라우저에 그대로 맡깁니다.
 */
const CACHE = "loan-assistant-v1";
const CORE = [
  "./",
  "./index.html",
  "./app.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // 파일 하나가 실패해도 설치 자체는 진행되도록 개별 처리
      Promise.all(
        CORE.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // GA4 등 외부 요청은 그대로 통과

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === "navigate") {
          const shell = await caches.match("./app.html");
          if (shell) return shell;
        }
        return new Response("오프라인 상태입니다. 인터넷 연결을 확인해 주세요.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      })
  );
});
