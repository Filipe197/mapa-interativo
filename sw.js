/* Service worker: deixa o site instalável e utilizável com pouca ou nenhuma internet.
   - Arquivos do site e dados: "rede primeiro" (pega a versão nova quando há internet; usa a cópia sem internet).
   - Blocos do mapa e capturas de tela: "cache primeiro" (guarda o que você já viu).
   VERSAO muda sozinha a cada commit (gancho ferramentas/pre-commit), junto com versao.json. */
const VERSAO = 'v-20261129-090010';
const APP = `app-${VERSAO}`;
const BLOCOS = `blocos-${VERSAO}`;
const IMAGENS = `imagens-${VERSAO}`;
const LIMITE_BLOCOS = 4000;   // quantidade máxima de blocos guardados
const LIMITE_IMAGENS = 300;

const ESSENCIAIS = [
  './', 'index.html', 'mapa.html', 'portal.css', 'portal.js', 'auto-atualizar.js', 'animais.html', 'style.css', 'app.js', 'sessao.js', 'reportar.js', 'manifest.webmanifest',
  'vendor/leaflet.min.js', 'vendor/leaflet.min.css', 'vendor/leaflet.markercluster-src.js', 'vendor/MarkerCluster.min.css',
  'dados/gta6.js', 'dados/rdr2.js', 'dados/zelda.js', 'mapas/zelda-hyrule-oficial.jpg', 'dados/blog.js', 'dados/blog-auto.js', 'icones.js', 'icones/icone-192.png', 'icones/icone-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(ESSENCIAIS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => ![APP, BLOCOS, IMAGENS].includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function limitar(nome, max) {
  const c = await caches.open(nome);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

async function cachePrimeiro(req, nome, max) {
  const c = await caches.open(nome);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') { c.put(req, res.clone()); limitar(nome, max); }
  return res;
}

async function redePrimeiro(req) {
  const c = await caches.open(APP);
  try {
    // 'no-cache': sempre confere com o servidor (senão o cache HTTP do navegador pode servir uma versão velha)
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch {
    return (await c.match(req)) || (await c.match(req.mode === 'navigate' && /mapa/.test(req.url) ? 'mapa.html' : 'index.html')) || Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname.startsWith('/_vercel/')) return; // contador de visitas do Vercel: sempre direto da rede
    if (url.pathname.includes('/mapas/')) { e.respondWith(cachePrimeiro(req, BLOCOS, LIMITE_BLOCOS)); return; }
    e.respondWith(redePrimeiro(req));
    return;
  }
  // capturas de tela do GTA 6 (repositório do Open GTA 6 Map) e fontes
  if (url.hostname === 'raw.githubusercontent.com' || url.hostname.endsWith('gstatic.com') || url.hostname === 'fonts.googleapis.com') {
    e.respondWith(cachePrimeiro(req, IMAGENS, LIMITE_IMAGENS));
  }
});
