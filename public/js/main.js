import { bindNavigation } from './core/dom.js';
import { addRoute, startRouter } from './core/router.js';
import { currentUser, mustChangePassword, restoreSession } from './core/session.js';
import { loadInstansi } from './core/settings.js';
import { loadYears } from './core/year.js';

/**
 * Lazy-loader rute SPA: modul fitur hanya diunduh saat halamannya benar-benar dibuka
 * sehingga muat awal lewat WiFi LAN jauh lebih ringan.
 */
let routeToken = 0;
const lazy = (loader, exportName) => async (params, query) => {
  const token = ++routeToken;
  const mod = await loader();
  if (token !== routeToken) return;
  return mod[exportName](params, query);
};

const riwayatRoute = lazy(() => import('./features/riwayat/riwayat.pages.js'), 'riwayatPage');

addRoute('login', lazy(() => import('./features/auth/auth.view.js?v=16'), 'loginView'));
addRoute('dashboard', lazy(() => import('./features/dashboard/dashboard.view.js?v=16'), 'dashboardView'));
addRoute('ruas', lazy(() => import('./features/ruas/ruas.pages.js'), 'ruasPage'));
addRoute('jbt', lazy(() => import('./features/jembatan/jembatan.pages.js'), 'jembatanPage'));
addRoute('io', lazy(() => import('./features/io/io.view.js?v=16'), 'ioView'));
addRoute('riw', riwayatRoute);
addRoute('pemeliharaan', riwayatRoute);
addRoute('kegiatan', riwayatRoute);
addRoute('dok', lazy(() => import('./features/dokumen/dokumen.pages.js'), 'dokumenPage'));
addRoute('peta', lazy(() => import('./features/peta/peta.view.js'), 'petaView'));
addRoute('trotoar', lazy(() => import('./features/trotoar/trotoar.view.js'), 'trotoarView'));
addRoute('tahun', lazy(() => import('./features/tahun/tahun.view.js'), 'tahunView'));
addRoute('pengguna', lazy(() => import('./features/pengguna/pengguna.pages.js'), 'penggunaPage'));
addRoute('audit', lazy(() => import('./features/audit/audit.view.js'), 'auditView'));
addRoute('pengaturan', lazy(() => import('./features/pengaturan/pengaturan.view.js'), 'pengaturanView'));
addRoute('akun', lazy(() => import('./features/akun/akun.view.js'), 'akunView'));

bindNavigation();
const [, restored] = await Promise.all([loadInstansi(), restoreSession()]);
if (restored && !mustChangePassword()) {
  await loadYears().catch(() => {});
}

startRouter({
  fallback: 'dashboard',
  guard: (name) => {
    const user = currentUser();
    if (!user && name !== 'login') return 'login';
    if (user && mustChangePassword() && name !== 'akun') return 'akun';
    if (user && name === 'login') return 'dashboard';
    return null;
  },
});
