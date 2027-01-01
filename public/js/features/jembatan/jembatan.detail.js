import { KOMPONEN } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { fmt, kondisiJembatanPill } from '../../core/format.js';
import { request } from '../../core/http.js';
import { page } from '../../core/layout.js';
import { hasCoord } from '../../core/maps.js';
import { isAdmin, isSuperAdmin } from '../../core/session.js';
import {
  bindCopyButtons,
  bindDetailTabs,
  bindPrintButtons,
  confirmDialog,
  detailHeader,
  formatApiError,
  kpiRow,
  kv,
  notify,
  printButtonHtml,
  renderAuditChangeCard,
  renderDetailTabs,
} from '../../core/ui.js';
import { bindYearLockBanner, getActiveYear, isYearLocked, loadYears, yearLockBannerHtml } from '../../core/year.js';
import { listAudit } from '../audit/audit.api.js';
import { initMiniMap, lokasiJembatanCard } from '../peta/lokasi.card.js';
import { bindDokumenCard, dokumenCard } from '../dokumen/dokumen.card.js';
import { listDokumen } from '../dokumen/dokumen.api.js';
import { listRiwayat } from '../riwayat/riwayat.api.js';
import { bindRiwayatCard, riwayatCard } from '../riwayat/riwayat.card.js';
import { deleteJembatan } from './jembatan.api.js';
import { jenisJembatan } from './jembatan.model.js';

export async function jembatanDetailView(no, year = getActiveYear()) {
  await loadYears();
  const [res, riwayat, dokumen, auditRes] = await Promise.all([
    request('GET', `/jembatan/${encodeURIComponent(no)}?tahun=${year}`),
    listRiwayat({ objek: 'jbt', ref: no }),
    listDokumen({ objek: 'jbt', ref: no }),
    isSuperAdmin() ? listAudit({ entitas: 'jembatan', kunci: `${year}:${no}`, per_page: 25 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
  ]);
  const j = res.data;
  const availableYears = Array.isArray(res.tahun_tersedia) ? res.tahun_tersedia : [year];
  const ruas = j.ruas_id ? `<a href="#ruas/${year}/${j.ruas_id}">${esc(j.ruas)}</a>` : esc(j.ruas || '—');

  const coordText = hasCoord(j) ? `${j.lat.toFixed(6)}, ${j.lng.toFixed(6)}` : 'Belum diisi';
  const ringkasanHtml = `
    <div class="card"><h3>Informasi Jembatan</h3>
      ${kv('Nama jembatan', j.nama)}${kv('No. jembatan', j.no)}${kv('Tahun data', year)}${kv('Jenis', jenisJembatan(j.no))}
      ${kv('Ruas jalan', ruas, { raw: true })}${kv('Tipe jembatan', j.tipe_struktur || '-')}${kv('STA', j.sta || '-')}
      ${kv('Koordinat', coordText)}${kv('Kecamatan', j.kecamatan)}
    </div>`;

  const kondisiHtml = `
    <div class="card"><h3>Kondisi Komponen (${year})</h3><table><tr><th>Komponen<th>Tipe (kode)<th>Kondisi</tr>
      ${KOMPONEN.map((c, i) => `<tr><td>${c}<td>${esc(j.tipe[i])}<td>${kondisiJembatanPill(j.kondisi[i])}</tr>`).join('')}
    </table></div>
    ${availableYears.length ? `
      <div class="card no-print"><h3>Ketersediaan Tahun</h3>
        <div class="acts" style="margin-bottom:0">
          ${availableYears.map((y) => `<a class="btn ${y === year ? '' : 'w'}" href="#jbt/${y}/${esc(j.no)}">Tahun ${y}</a>`).join('')}
        </div>
      </div>` : ''}`;

  const tabs = [
    { id: 'ringkasan', label: 'Ringkasan', html: ringkasanHtml },
    { id: 'kondisi', label: 'Kondisi per Tahun', html: kondisiHtml },
    { id: 'riwayat', label: `Kegiatan (${riwayat.length})`, html: riwayatCard('jbt', j.no, riwayat, j.panjang, year) },
    { id: 'dokumen', label: `Dokumen & Foto (${dokumen.length})`, html: dokumenCard('jbt', j.no, dokumen) },
    { id: 'peta', label: 'Peta', html: lokasiJembatanCard(j, year) },
    { id: 'perubahan', label: 'Perubahan Data', html: renderAuditChangeCard(auditRes.data ?? [], isSuperAdmin()) },
  ];

  const locked = isYearLocked(year);

  page('jbt', 'Detail Jembatan', `Tahun ${year} · Informasi lengkap jembatan${locked ? ' · Terkunci' : ''}`,
    yearLockBannerHtml(year)
    + detailHeader({
      backHref: `jbt/${year}`, backLabel: `Kembali ke Jembatan (${year})`, title: j.nama,
      subtitle: `Tahun ${year} · No. ${j.no} · ${j.kecamatan}`, editHref: `jbt/${year}/${j.no}/edit`, canEdit: isAdmin() && !locked,
    })
    + `<div class="acts no-print" style="margin-top:0">${printButtonHtml('Cetak Detail')}</div>`
    + kpiRow([
      ['Panjang', `${fmt(j.panjang)} m`], ['Lebar', `${fmt(j.lebar)} m`],
      ['Jumlah bentang', j.bentang], ['Kondisi', kondisiJembatanPill(j.nilai_kondisi), { raw: true }],
    ])
    + renderDetailTabs(tabs));

  bindDetailTabs();
  bindPrintButtons();
  bindCopyButtons();
  bindYearLockBanner();
  bindRiwayatCard();
  bindDokumenCard();
  initMiniMap(j);
  $('#btn-delete')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Hapus Jembatan',
      message: `Hapus data jembatan "${j.nama}" (${j.no}) untuk tahun ${year}?`,
      detail: 'Jika ini adalah tahun terakhir jembatan dan masih terdapat catatan kegiatan atau dokumen, penghapusan akan ditolak.',
      confirmText: 'Ya, Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteJembatan(j.no, year);
      notify('Data jembatan berhasil dihapus.', 'success');
      location.hash = `jbt/${year}`;
    } catch (error) {
      notify(formatApiError(error), 'error', { duration: 7000 });
    }
  });
}
