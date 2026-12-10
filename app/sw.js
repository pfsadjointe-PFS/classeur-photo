/*
 * Service worker : garde l'application sur le téléphone pour qu'elle s'ouvre sans réseau.
 * Changer VERSION à chaque mise en ligne pour que les téléphones prennent la nouvelle version.
 * Les appels au serveur IA ne sont jamais mis en cache.
 */
const VERSION = 'classeur-pfs-v7';
const FICHIERS = [
  './', 'index.html', 'styles.css', 'app.js', 'config.js', 'auth.js', 'registre.js', 'porte.js', 'brouillon.js',
  'reglages.html', 'reglages.js', 'reglages-client.js',
  'resultats.html', 'resultats.js', 'stats.js', 'export-excel.js', 'xlsx.js', 'manifest.webmanifest', 'vendor/msal-browser.min.js',
  'moteur/nhla.js', 'moteur/format.js', 'moteur/geometrie.js',
  'icones/icone.svg', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Réseau d'abord (pour avoir la dernière version), sinon la copie gardée.
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Retour de connexion Microsoft : jamais de copie gardée.
  if (url.pathname.endsWith('/redirect.html') || url.pathname.includes('/vendor/msal-redirect-bridge')) return;
  e.respondWith(
    fetch(req)
      .then(rep => { if (rep.ok) { const copie = rep.clone(); caches.open(VERSION).then(c => c.put(req, copie)); } return rep; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
