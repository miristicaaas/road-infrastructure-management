import { esc } from './dom.js';
import { request } from './http.js';
import { refresh } from './router.js';
import { isSuperAdmin } from './session.js';
import { confirmDialog, formatApiError, formatDateTimeId, notify } from './ui.js';

const STORAGE_KEY = 'si_jalan_active_year';

let cache = null;
let activeYear = readStoredYear();

function readStoredYear() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : null;
  } catch {
    return null;
  }
}

export function setActiveYear(year) {
  const num = Number(year);
  if (!Number.isInteger(num) || num < 2000 || num > 2100) return activeYear;
  activeYear = num;
  try {
    sessionStorage.setItem(STORAGE_KEY, String(num));
  } catch {
    // Abaikan bila sessionStorage dibatasi peramban.
  }
  return activeYear;
}

export function getActiveYear() {
  return activeYear ?? cache?.defaultYear ?? cache?.years?.[0] ?? new Date().getFullYear();
}

export function getYearList() {
  return cache?.years ?? [getActiveYear()];
}

export function getLockedYears() {
  return cache?.lockedYears ?? [];
}

export function getCurrentSystemYear() {
  return cache?.currentYear ?? new Date().getFullYear();
}

export function isYearLocked(year) {
  if (year === null || year === undefined || year === '' || year === 'semua') return false;
  const num = Number(year);
  return Boolean(cache?.lockedSet?.has(num));
}

export function getYearMeta(year) {
  const num = Number(year);
  return cache?.stats?.find((row) => Number(row.tahun) === num) ?? null;
}

export function yearOptionLabel(year) {
  return isYearLocked(year) ? `Tahun ${year} (Terkunci)` : `Tahun ${year}`;
}

export function invalidateYears() {
  cache = null;
}

/**
 * Memuat daftar tahun inventaris dari database (GET /api/tahun).
 * Tahun aktif diingat selama sesi dan diselaraskan dengan daftar tahun terdaftar.
 */
export async function loadYears(force = false) {
  if (!force && cache) {
    return { ...cache, activeYear: getActiveYear() };
  }
  const res = await request('GET', '/tahun');
  const years = Array.isArray(res.years) && res.years.length
    ? res.years.map(Number).sort((a, b) => b - a)
    : [new Date().getFullYear()];
  const stats = Array.isArray(res.data) ? res.data : [];
  const lockedYears = Array.isArray(res.locked_years)
    ? res.locked_years.map(Number)
    : stats.filter((row) => row.terkunci).map((row) => Number(row.tahun));
  const defaultYear = Number(res.default_year) || years[0];
  const currentYear = Number(res.current_year) || new Date().getFullYear();
  cache = {
    years,
    stats,
    lockedYears,
    lockedSet: new Set(lockedYears),
    defaultYear,
    currentYear,
  };
  if (activeYear === null || !years.includes(activeYear)) {
    setActiveYear(defaultYear);
  }
  return { ...cache, activeYear: getActiveYear() };
}

/** Mengembalikan tahun bila segmen URL cocok dengan daftar tahun terdaftar, atau null. */
export function resolveYearParam(segment, years) {
  if (!segment || !/^\d{4}$/.test(segment)) return null;
  const num = Number(segment);
  return years.includes(num) ? num : null;
}

/** Menampilkan banner informasi bila tahun yang sedang dibuka terkunci oleh Super Admin. */
export function yearLockBannerHtml(year) {
  if (!isYearLocked(year)) return '';
  const meta = getYearMeta(year);
  const by = meta?.dikunci_oleh_username ? ` oleh ${esc(meta.dikunci_oleh_username)}` : '';
  const at = meta?.dikunci_pada ? ` pada ${esc(formatDateTimeId(meta.dikunci_pada))}` : '';
  const actions = isSuperAdmin()
    ? `<div class="lock-banner-acts">
         <button type="button" class="w sm" data-unlock-year="${Number(year)}">Buka Kunci Tahun ${Number(year)}</button>
         <a class="btn w sm" href="#tahun">Kelola Tahun</a>
       </div>`
    : '';
  return `
    <div class="card alert-banner lock-banner no-print" role="status">
      <div>
        <b>Data Tahun ${Number(year)} Terkunci (Hanya Baca)</b>
        <p>Tahun ini dikunci${by}${at}. Penambahan, pengubahan, penghapusan, dan impor data untuk tahun ${Number(year)} dinonaktifkan hingga kunci dibuka oleh Super Admin.</p>
      </div>
      ${actions}
    </div>`;
}

/** Menghubungkan tombol "Buka Kunci Tahun" di dalam banner kunci (khusus Super Admin). */
export function bindYearLockBanner(onUnlocked = null) {
  document.querySelectorAll('button[data-unlock-year]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const y = Number(btn.dataset.unlockYear);
      const ok = await confirmDialog({
        title: `Buka Kunci Tahun ${y}`,
        message: `Buka kunci data tahun ${y} agar dapat diubah kembali?`,
        detail: 'Setelah selesai mengubah data, Anda dapat mengunci kembali tahun ini melalui menu Kelola Tahun.',
        confirmText: 'Ya, Buka Kunci',
      });
      if (!ok) return;
      btn.disabled = true;
      try {
        await request('POST', `/tahun/${y}/kunci`, { terkunci: false });
        invalidateYears();
        await loadYears(true);
        notify(`Kunci data tahun ${y} berhasil dibuka. Data kini dapat diubah.`, 'success');
        if (typeof onUnlocked === 'function') await onUnlocked(y);
        else await refresh();
      } catch (error) {
        notify(formatApiError(error), 'error', { duration: 7000 });
        btn.disabled = false;
      }
    });
  });
}
