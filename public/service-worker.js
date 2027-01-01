const CACHE_NAME = 'si-jalan-laravel-v31';
const APP_SHELL = [
  './',
  'manifest.webmanifest',
  'style.css',
  'fonts/plus-jakarta-sans-latin.woff2',
  'fonts/source-serif-4-latin.woff2',
  'report.css',
  'report-landscape.css',
  'js/pwa.js',
  'js/main.js',
  'js/report-print.js',
  'js/core/berkas.js',
  'js/core/constants.js',
  'js/core/dom.js',
  'js/core/form.js',
  'js/core/format.js',
  'js/core/foto.js',
  'js/core/http.js',
  'js/core/icons.js',
  'js/core/layout.js',
  'js/core/leaflet.js',
  'js/core/maps.js',
  'js/core/router.js',
  'js/core/session.js',
  'js/core/settings.js',
  'js/core/qr.js',
  'js/core/ui.js',
  'js/core/wilayah.js',
  'js/core/year.js',
  'js/core/xlsx/io.normalize.js',
  'js/core/xlsx/io.repair.js',
  'js/core/xlsx/io.smart.js',
  'js/core/xlsx/sheet.js',
  'js/core/xlsx/zip.js',
  'js/core/xlsx/table.js',
  'js/features/akun/akun.api.js',
  'js/features/akun/akun.view.js',
  'js/features/akun/duaLangkah.js',
  'js/features/audit/audit.api.js',
  'js/features/audit/audit.view.js',
  'js/features/auth/auth.view.js',
  'js/features/auth/login.markup.js',
  'js/features/dashboard/dashboard.api.js',
  'js/features/dashboard/dashboard.charts.js',
  'js/features/dashboard/dashboard.stats.js',
  'js/features/dashboard/dashboard.view.js',
  'js/features/dokumen/dokumen.api.js',
  'js/features/dokumen/dokumen.card.js',
  'js/features/dokumen/dokumen.form.js',
  'js/features/dokumen/dokumen.foto.js',
  'js/features/dokumen/dokumen.model.js',
  'js/features/dokumen/dokumen.pages.js',
  'js/features/dokumen/dokumen.view.js',
  'js/features/jembatan/jembatan.api.js',
  'js/features/jembatan/jembatan.detail.js',
  'js/features/jembatan/jembatan.form.js',
  'js/features/jembatan/jembatan.model.js',
  'js/features/jembatan/jembatan.pages.js',
  'js/features/jembatan/jembatan.view.js',
  'js/features/io/io.api.js',
  'js/features/io/io.detect.js',
  'js/features/io/io.dialog.js',
  'js/features/io/io.forms.js',
  'js/features/io/io.read.js',
  'js/features/io/io.schema.js',
  'js/features/io/io.view.js',
  'js/features/pengaturan/pengaturan.api.js',
  'js/features/pengaturan/pengaturan.view.js',
  'js/features/pengguna/pengguna.api.js',
  'js/features/pengguna/pengguna.form.js',
  'js/features/pengguna/pengguna.pages.js',
  'js/features/pengguna/pengguna.view.js',
  'js/features/peta/lokasi.card.js',
  'js/features/peta/peta.view.js',
  'js/features/riwayat/riwayat.api.js',
  'js/features/riwayat/riwayat.card.js',
  'js/features/riwayat/riwayat.form.js',
  'js/features/riwayat/riwayat.foto.js',
  'js/features/riwayat/riwayat.model.js',
  'js/features/riwayat/riwayat.pages.js',
  'js/features/riwayat/riwayat.print.js',
  'js/features/riwayat/riwayat.report.js',
  'js/features/riwayat/riwayat.view.js',
  'js/features/riwayat/riwayat.xlsx.js',
  'js/features/ruas/ruas.api.js',
  'js/features/ruas/ruas.detail.js',
  'js/features/ruas/ruas.form.js',
  'js/features/ruas/ruas.pages.js',
  'js/features/ruas/ruas.view.js',
  'js/features/tahun/tahun.api.js',
  'js/features/tahun/tahun.purge.js',
  'js/features/tahun/tahun.view.js',
  'js/features/trotoar/trotoar.api.js',
  'js/features/trotoar/trotoar.detail.js',
  'js/features/trotoar/trotoar.form.js',
  'js/features/trotoar/trotoar.view.js',
  'assets/apple-touch-icon.png',
  'assets/favicon-32.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/logo.png',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-shadow.png',
];

const scopeUrl = self.registration.scope;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        const results = await Promise.allSettled(
          APP_SHELL.map((path) => fetch(new Request(new URL(path, scopeUrl), { cache: 'reload' }))
            .then((res) => (res.ok ? cache.put(new URL(path, scopeUrl), res) : Promise.reject(new Error(`HTTP ${res.status}`))))),
        );
        results.forEach((result, index) => {
          if (result.status === 'rejected') {
            console.warn(`Precache gagal untuk ${APP_SHELL[index]}:`, result.reason);
          }
        });
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith('si-jalan-') && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);

  if (request.method !== 'GET' || requestUrl.origin !== self.location.origin) return;

  if (requestUrl.pathname.includes('/api/') || requestUrl.pathname.startsWith('/laporan/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME)
                .then((cache) => cache.put(new URL('./', scopeUrl), copy)),
            );
          }
          return response;
        })
        .catch(() => caches.match(new URL('./', scopeUrl))),
    );
    return;
  }

  const isCodeAsset = /\.(?:css|js)$/i.test(requestUrl.pathname);
  if (isCodeAsset) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {}),
            );
          }
          return response;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  const isStaticAsset = /\.(?:png|jpe?g|webmanifest|woff2?)$/i.test(requestUrl.pathname);
  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(request)
      .then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
        }
        return response;
      })),
  );
});
