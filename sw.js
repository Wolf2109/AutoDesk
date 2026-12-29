'use strict';
const CACHE = 'autodesk-ui-v452-release12';
const NET_TIMEOUT = 4000; // ms: na slaboj vezi posle toga se odmah koristi keširana kopija
const FILES = [
  "./src/css/glass-theme.css?v=unifiedGlass100",
  "./src/css/date-picker.css?v=dateglass100",
  "./src/js/date-picker.js?v=datetime100",
  "./src/css/modal-scroll.css?v=7",
  "./assets/images/tool-logos/DFB.webp",
  "./assets/images/tool-logos/MMS-Black_logo_690x209px.webp",
  "./assets/images/tool-logos/MMS-White_logo_690x209px.webp",
  "./assets/images/tool-logos/bvfiles.webp",
  "./assets/images/tool-logos/otofix.webp",
  "./assets/images/tool-logos/stgfiles-logo.webp",
  "./src/css/daily-ux.css?v=4",
  "./src/css/mobile-no-hover.css?v=2",
  "./src/css/cards.css?v=37",
  "./data/vehicles_gain.json",
  "./src/js/performance.js",
  "./src/css/performance.css",
  "./src/js/drag-ui.js",
  "./src/css/consistent-ui.css?v=21",
  "./src/js/workspace31.js?v=clientvehicles64",
  "./src/css/workspace31.css?v=glass2",
  "./src/css/tidy.css?v=7",
  "./downloads.html",
  "./src/js/downloads.js?v=452",
  "./src/css/downloads.css",
  "./docs/MotorCore_OS_Prirucnik.pdf",
  "./",
  "./index.html",
  "./src/css/style.css?v=3",
  "./src/css/overhaul.css?v=18",
  "./src/css/light-theme.css",
  "./src/js/theme.js",
  "./src/css/site-theme.css",
  "./src/css/motion.css?v=48",
  "./config/firebase-config.js",
  "./src/js/app.js?v=premium135",
  "./src/js/hex-editor.js",
  "./src/js/map-finder-worker.js",
  "./src/js/workshop.js?v=archivemobile52",
  "./src/js/polish.js",
  "./src/css/workshop.css?v=48",
  "./src/js/dropdowns.js?v=glass100",
  "./src/js/motion.js",
  "./src/js/update-config.js",
  "./src/js/updates.js?v=updateglass",
  "./src/js/catalog-updates.js",
  "./src/js/dtc.js",
  "./src/js/ecu-brand-logos.js",
  "./src/js/vehicle-brand-logos.js",
  "./src/js/vehicle-search.js?v=catalogflow72",
  "./src/js/ecu-search.js?v=catalogflow72",
  "./src/js/ecu-label.js",
  "./src/js/vehicle-search-config.js",
  "./src/js/native-bridge.js",
  "./src/js/power.js",
  "./src/js/print-docs.js?v=premium136",
  "./src/js/local-api.js",
  "./src/js/cloud-sync.js",
  "./src/js/private-cache.js",
  "./src/js/private-vehicles.js",
  "./src/js/fuel-qr.js",
  "./src/js/fuel.js",
  "./src/js/tools.js?v=4",
  "./manifest.json",
  "./assets/icons/favicon.ico",
  "./assets/images/logo.png",
  "./assets/images/logo-mark.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./ecu-brands/10.png",
  "./ecu-brands/11.png",
  "./ecu-brands/15.png",
  "./ecu-brands/18.png",
  "./ecu-brands/19.png",
  "./ecu-brands/20.png",
  "./ecu-brands/22.png",
  "./ecu-brands/27.png",
  "./ecu-brands/3.png",
  "./ecu-brands/30.png",
  "./ecu-brands/31.png",
  "./ecu-brands/33.png",
  "./ecu-brands/34.png",
  "./ecu-brands/36.png",
  "./ecu-brands/37.png",
  "./ecu-brands/38.png",
  "./ecu-brands/39.png",
  "./ecu-brands/40.png",
  "./ecu-brands/48.png",
  "./ecu-brands/52.png",
  "./ecu-brands/55.png",
  "./ecu-brands/57.png",
  "./ecu-brands/59.png",
  "./ecu-brands/68.png",
  "./ecu-brands/69.png",
  "./ecu-brands/7.png",
  "./ecu-brands/70.png",
  "./ecu-brands/72.png",
  "./ecu-brands/8.png",
  "./ecu-brands/9.png",
  "./src/css/workshop.css?v=50",
  "./src/js/performance.js?v=manualengine72",
  "./src/css/downloads.css?v=440",
  "./src/css/style.css?v=2",
  "./src/css/release-ui.css?v=452j"
];
const SDK = 'https://www.gstatic.com/firebasejs/';

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(url => new Request(url, {cache: "reload"})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'autodesk-public-catalogs-v1').map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;

  // Firebase SDK: prvo keš, da se aplikacija pokrene i bez interneta (podaci tada ostaju samo za pregled).
  if (req.url.startsWith(SDK)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    })));
    return;
  }

  // Originalni Google fontovi: sačuvaj uspešno učitane stilove i fontove za offline rad.
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(CACHE).then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') await cache.put(req, res.clone()).catch(() => {});
      return res;
    }));
    return;
  }
  if (u.origin !== self.location.origin) return;

  // Catalog requests are cache-first in catalog-updates.js; do not revalidate here.
  if (/\/data\/(vehicles-database|ecu_database|dtc-database|vehicles_gain)\.json$/.test(u.pathname)) {
    if (req.cache === 'no-store' || req.cache === 'no-cache') { e.respondWith(fetch(req)); return; }
    e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
    return;
  }

  // Fajlovi aplikacije (i config/firebase-config.js, da se prijava i pokretanje rade bez interneta): prvo mreža, a keš kada nema interneta.
  // Ako postoji keširana kopija a mreža ne odgovori u roku, odmah se prikazuje keš (mreža se i dalje dovršava i osvežava keš).
  e.respondWith((async () => {
    const net = fetch(req, {cache: "no-cache"}).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      return r;
    });
    const hit = await caches.match(req);
    if (!hit) return net.catch(() => Response.error());
    e.waitUntil(net.catch(() => {}));
    const slow = new Promise(resolve => setTimeout(() => resolve(hit), NET_TIMEOUT));
    return Promise.race([net.catch(() => hit), slow]);
  })());
});
