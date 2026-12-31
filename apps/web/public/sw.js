/**
 * Service worker mínimo do app do tutor (PET-9, PET-34).
 * Não guarda conteúdo em cache: só a página estática de "sem conexão", servida quando a rede
 * falha ao abrir uma página. Para desligar: troque por um sw.js que chama
 * self.registration.unregister() e apaga os caches.
 */
const CACHE = "petsystem-offline-v2";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  if (new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req).catch(() =>
      caches.match(OFFLINE_URL).then((res) => res ?? new Response("Sem conexão", { headers: { "Content-Type": "text/html; charset=utf-8" } })),
    ),
  );
});

// Avisos do carro (PET-197). A API manda { title, body }.
self.addEventListener("push", (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch {
    dados = {};
  }
  event.waitUntil(
    self.registration.showNotification(dados.title || "Aviso da creche", { body: dados.body || "", icon: "/favicon.svg" }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abertas) => (abertas[0] ? abertas[0].focus() : self.clients.openWindow("/"))),
  );
});
