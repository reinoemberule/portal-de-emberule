/* sw.js — Service Worker do Joguinho de Emberule (v6.09)
 *
 * Existe para o Chrome do Android reconhecer o jogo como aplicativo
 * instalável (a instalação exige um service worker com handler de
 * fetch registrado na raiz do site, ao lado do jogo.html).
 *
 * Estratégia de cache — pensada para o jogo NUNCA ficar preso numa
 * versão velha:
 *  - Documentos HTML (o jogo.html e qualquer navegação/documento):
 *    NETWORK-FIRST sempre. A resposta vem da rede; o cache só entra
 *    como último recurso, se a rede falhar.
 *  - Assets estáticos (imagens e áudios): cache-first, com a rede
 *    como fallback (e o que vier da rede entra no cache).
 *  - Todo o resto (scripts, estilos, fontes, manifest, chamadas de
 *    API, métodos que não sejam GET, origens externas): NÃO é
 *    interceptado nem cacheado — vai direto para a rede.
 *    Na dúvida entre cachear e não cachear: NÃO cachear.
 */

var CACHE_NAME = "emberule-assets-v1";

/* Extensões tratadas como asset estático (imagens e áudios). */
var ASSET_EXTS = [
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico",
  ".mp3", ".ogg", ".wav", ".m4a", ".aac"
];

self.addEventListener("install", function () {
  /* Ativa a versão nova do worker sem esperar as abas antigas fecharem. */
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME) return caches.delete(key);
          return null;
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isDocumentRequest(request, url) {
  if (request.mode === "navigate") return true;
  if (request.destination === "document") return true;
  /* Qualquer .html pedido diretamente também é documento. */
  var path = url.pathname.toLowerCase();
  return path.endsWith(".html") || path.endsWith(".htm") || path.endsWith("/");
}

function isStaticAsset(url) {
  var path = url.pathname.toLowerCase();
  for (var i = 0; i < ASSET_EXTS.length; i++) {
    if (path.endsWith(ASSET_EXTS[i])) return true;
  }
  return false;
}

self.addEventListener("fetch", function (event) {
  var request = event.request;

  /* Só GET da própria origem entra nas estratégias abaixo. */
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isDocumentRequest(request, url)) {
    /* NETWORK-FIRST: documento sempre vem da rede primeiro.
       O cache é só o último recurso, quando a rede falha. */
    event.respondWith(
      fetch(request)
        .then(function (response) {
          /* Guarda uma cópia fresca como rede de segurança offline. */
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(request, copy);
            });
          }
          return response;
        })
        .catch(function () {
          return caches.match(request, { ignoreSearch: true });
        })
    );
    return;
  }

  if (isStaticAsset(url)) {
    /* CACHE-FIRST só para imagens e áudios; a rede é o fallback
       e o que vier dela fica guardado para as próximas vezes. */
    event.respondWith(
      caches.match(request).then(function (cached) {
        if (cached) return cached;
        return fetch(request).then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(request, copy);
            });
          }
          return response;
        });
      })
    );
    return;
  }

  /* Todo o resto: sem respondWith, o navegador busca na rede
     normalmente e nada é cacheado. */
});
