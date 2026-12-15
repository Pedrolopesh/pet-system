/**
 * Service worker mínimo do app do tutor (PET-9).
 * Não guarda conteúdo em cache: só pré-cacheia a tela de "sem conexão" e a usa quando o app
 * instalado é aberto sem internet. Sem ele a instalação não é válida e abrir offline daria erro.
 */
const OFFLINE_URL = "/offline/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open("petsystem-shell").then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  // Só navegação de página (mesma origem): offline, responde com a tela de sem conexão.
  if (req.mode === "navigate" && new URL(req.url).origin === self.location.origin) {
    event.respondWith(
      fetch(req).catch(() => caches.match(OFFLINE_URL).then((res) => res ?? new Response("Sem conexão", { headers: { "Content-Type": "text/html; charset=utf-8" } }))),
    );
  }
});
