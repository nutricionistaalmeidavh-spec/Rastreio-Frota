// Gerado no build. Guarda só a casca do app; dados e fotos nunca passam por aqui.
const NOME = 'campo-__VERSAO__', ARQUIVOS = __ARQUIVOS__;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(NOME).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('campo-') && k !== NOME).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    // Rede primeiro, com prazo curto: sinal fraco não pode deixar o técnico olhando tela branca.
    e.respondWith((async () => {
      const guardada = await caches.match('/', { cacheName: NOME }), rede = fetch(e.request);
      if (!guardada) return rede;
      return Promise.race([rede.then((r) => (r.ok ? r : guardada)).catch(() => guardada), new Promise((ok) => setTimeout(() => ok(guardada), 3000))]);
    })()); return;
  }
  e.respondWith(caches.match(e.request, { cacheName: NOME }).then((r) => r || fetch(e.request)));
});
// Aviso: chega vazio. O texto é buscado aqui, com a sessão de quem está neste celular.
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let l = [];
    try { const r = await fetch('/api/avisos?recentes=1', { credentials: 'same-origin' }); if (r.ok) l = await r.json(); } catch { /* sem internet: mostra o aviso geral */ }
    if (!l.length) l = [{ id: 'geral', titulo: 'Há um aviso novo', texto: 'Abra o app para ver.', rota: '/avisos' }];
    for (const a of l) await self.registration.showNotification(a.titulo, { body: a.texto, tag: a.id, icon: '/api/icone.png', badge: '/icone.png', lang: 'pt-BR', data: a.rota });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = new URL(e.notification.data || '/', location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (js) => { const j = js[0]; if (!j) return self.clients.openWindow(url); await j.focus(); return j.navigate(url).catch(() => self.clients.openWindow(url)); }));
});
