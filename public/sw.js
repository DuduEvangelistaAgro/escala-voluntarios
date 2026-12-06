/* Service worker da Escala de Voluntários.
   Objetivo: deixar o site instalável e abrir rápido. Nunca intercepta o Firebase. */

// Mude a versão a cada deploy para os aparelhos baixarem os arquivos novos.
const VERSAO = 'escala-v2';
const CASCA = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/logo-organizacao.png',
  '/assets/logo-ministerio.png',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/assets/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSAO)
      .then(function (c) { return c.addAll(CASCA); })
      .catch(function () { /* se algum arquivo falhar, segue sem cache */ })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (ks) {
        return Promise.all(ks.filter(function (k) { return k !== VERSAO; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Tudo que não é desta origem (Firebase, gstatic) passa direto, sem tocar.
  if (url.origin !== self.location.origin) return;

  // Navegação: rede primeiro, para a pessoa sempre pegar a versão nova.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(function (res) {
          const copia = res.clone();
          caches.open(VERSAO).then(function (c) { c.put('/index.html', copia); });
          return res;
        })
        .catch(function () {
          return caches.match('/index.html').then(function (r) {
            return r || new Response('Sem conexão.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
          });
        })
    );
    return;
  }

  // Imagens e demais arquivos próprios: cache primeiro.
  e.respondWith(
    caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          const copia = res.clone();
          caches.open(VERSAO).then(function (c) { c.put(req, copia); });
        }
        return res;
      });
    })
  );
});
