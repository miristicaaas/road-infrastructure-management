import { KONDISI, KONDISI_CLASS, PERKERASAN } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { dominantKondisi, dominantPerkerasan, fmt, kondisiPill, percent, pill, statusPill } from '../../core/format.js';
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
import { listJembatan } from '../jembatan/jembatan.api.js';
import { initMiniMap, lokasiRuasCard } from '../peta/lokasi.card.js';
import { bindDokumenCard, dokumenCard } from '../dokumen/dokumen.card.js';
import { listDokumen } from '../dokumen/dokumen.api.js';
import { listRiwayat } from '../riwayat/riwayat.api.js';
import { bindRiwayatCard, riwayatCard } from '../riwayat/riwayat.card.js';
import { deleteRuas, getRuas, getRuasResponse } from './ruas.api.js';

const conditionRows = (r) => KONDISI
  .map((label, i) => `<tr><td>${pill(label, KONDISI_CLASS[i])}<td>${fmt(r.kondisi[i])} km<td>${percent(r.kondisi[i], r.panjang)}</tr>`)
  .join('');

const pavementRows = (r) => PERKERASAN
  .map((label, i) => (r.perkerasan[i] > 0 ? `<tr><td>${label}<td>${fmt(r.perkerasan[i])} km<td>${percent(r.perkerasan[i], r.panjang)}</tr>` : ''))
  .join('');

const bridgeRows = (bridges, year) => bridges
  .map((j) => `<tr data-go="jbt/${year}/${esc(j.no)}" tabindex="0"><td>${esc(j.nama)}<td>${fmt(j.panjang)} m x ${fmt(j.lebar)} m<td>${j.bentang}<td>${statusPill(j.status)}</tr>`)
  .join('') || '<tr><td colspan=4 class="mut">Tidak ada jembatan</tr>';

export async function ruasDetailView(id, year = getActiveYear()) {
  await loadYears();
  let res;
  try {
    res = await getRuasResponse(id, year);
  } catch (error) {
    if (error.status === 404) {
      let master = null;
      try {
        master = await getRuas(id, null);
      } catch {
        master = null;
      }
      page('ruas', 'Detail Ruas Jalan', `Tahun ${year}`, `
        <div class="card">
          <h3>Data Ruas Belum Tersedia untuk Tahun ${year}</h3>
          <p>${master
            ? `Ruas <b>${esc(master.nama)}</b> (No. ${master.id}) belum memiliki catatan kondisi pada tahun ${year}.`
            : `Ruas no. ${id} tidak ditemukan pada tahun ${year}.`}</p>
          <div class="acts" style="margin-bottom:0">
            <a class="btn w" href="#ruas/${year}">Kembali ke Daftar Ruas ${year}</a>
            <a class="btn" href="#tahun">Lihat Daftar Tahun</a>
          </div>
        </div>`);
      return;
    }
    throw error;
  }

  const r = res.data;
  const availableYears = Array.isArray(res.tahun_tersedia) ? res.tahun_tersedia : [year];
  const dataYear = r.tahun ?? year;

  const [allBridges, riwayat, dokumen, auditRes] = await Promise.all([
    listJembatan(dataYear),
    listRiwayat({ objek: 'ruas', ref: id }),
    listDokumen({ objek: 'ruas', ref: id }),
    isSuperAdmin() ? listAudit({ entitas: 'ruas', kunci: `${dataYear}:${id}`, per_page: 25 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
  ]);
  const bridges = allBridges.filter((j) => j.ruas_id === r.id);
  const coordText = hasCoord(r) ? `${r.lat.toFixed(6)}, ${r.lng.toFixed(6)}` : 'Belum diisi';

  const yearLinks = availableYears.length > 1
    ? `<div class="filter-chip-bar no-print"><span>Tersedia pada tahun: ${availableYears.map((y) => (y === dataYear
      ? `<b>${y}</b>`
      : `<a href="#ruas/${y}/${r.id}">${y}</a>`)).join(' · ')}</span></div>`
    : '';

  const ringkasanHtml = `
    <div class="g2">
      <div class="card"><h3>Informasi Ruas Jalan</h3>
        ${kv('Nama ruas', r.nama)}${kv('No. ruas', r.id)}${kv('Kecamatan', r.kecamatan)}
        ${kv('Akses ke jalan (N/P/K)', r.akses || '—')}${kv('Tahun data', dataYear)}
        ${kv('LHR (kendaraan/hari)', r.lhr || 'Belum diisi')}${kv('Koordinat', coordText)}
        ${kv('Keterangan', r.keterangan || '—')}
      </div>
      <div class="card"><h3>Jembatan pada Ruas Ini (${bridges.length})</h3>
        <table><tr><th>Jembatan<th>Ukuran<th>Bentang<th>Kondisi</tr>${bridgeRows(bridges, dataYear)}</table>
      </div>
    </div>`;

  const kondisiHtml = `
    <div class="g2">
      <div class="card"><h3>Kondisi Jalan (${dataYear})</h3><table><tr><th>Kondisi<th>Panjang<th>Persentase</tr>${conditionRows(r)}</table></div>
      <div class="card"><h3>Jenis Perkerasan (${dataYear})</h3><table><tr><th>Jenis<th>Panjang<th>Persentase</tr>${pavementRows(r)}</table></div>
    </div>
    <div class="card no-print"><h3>Ketersediaan Tahun</h3>
      <p class="mut" style="margin-top:0">Klik tahun untuk membandingkan catatan kondisi ruas ini di tahun lain:</p>
      <div class="acts" style="margin-bottom:0">
        ${availableYears.map((y) => `<a class="btn ${y === dataYear ? '' : 'w'}" href="#ruas/${y}/${r.id}">Tahun ${y}</a>`).join('')}
      </div>
    </div>`;

  const tabs = [
    { id: 'ringkasan', label: 'Ringkasan', html: ringkasanHtml },
    { id: 'kondisi', label: 'Kondisi & Perkerasan', html: kondisiHtml },
    { id: 'riwayat', label: `Kegiatan (${riwayat.length})`, html: riwayatCard('ruas', r.id, riwayat, r.panjang, dataYear) },
    { id: 'dokumen', label: `Dokumen & Foto (${dokumen.length})`, html: dokumenCard('ruas', r.id, dokumen) },
    { id: 'peta', label: 'Peta', html: lokasiRuasCard(r, dataYear) },
    { id: 'perubahan', label: 'Perubahan Data', html: renderAuditChangeCard(auditRes.data ?? [], isSuperAdmin()) },
  ];

  const locked = isYearLocked(dataYear);

  page('ruas', 'Detail Ruas Jalan', `Tahun ${dataYear} · Informasi lengkap ruas jalan${locked ? ' · Terkunci' : ''}`,
    yearLockBannerHtml(dataYear)
    + detailHeader({
      backHref: `ruas/${dataYear}`, backLabel: `Kembali ke Data Ruas Jalan (${dataYear})`, title: r.nama,
      subtitle: `Tahun ${dataYear} · Ruas no. ${r.id} · ${r.kecamatan}`, editHref: `ruas/${dataYear}/${r.id}/edit`, canEdit: isAdmin() && !locked,
    })
    + `<div class="acts no-print" style="margin-top:0">${printButtonHtml('Cetak Detail')}</div>`
    + yearLinks
    + kpiRow([
      ['Panjang ruas', `${fmt(r.panjang)} km`],
      ['Lebar ruas', `${fmt(r.lebar)} m`],
      ['Perkerasan', dominantPerkerasan(r.perkerasan)],
      ['Kondisi', kondisiPill(dominantKondisi(r.kondisi)), { raw: true }],
    ])
    + renderDetailTabs(tabs));

  bindDetailTabs();
  bindPrintButtons();
  bindCopyButtons();
  bindYearLockBanner();
  bindRiwayatCard();
  bindDokumenCard();
  initMiniMap(r, '#1e4e8c');
  $('#btn-delete')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Hapus Ruas Jalan',
      message: `Hapus data ruas "${r.nama}" untuk tahun ${dataYear}?`,
      detail: 'Jika ini adalah tahun terakhir ruas dan masih terdapat jembatan, kegiatan, atau dokumen, penghapusan akan ditolak.',
      confirmText: 'Ya, Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteRuas(r.id, dataYear);
      notify('Data ruas berhasil dihapus.', 'success');
      location.hash = `ruas/${dataYear}`;
    } catch (error) {
      notify(formatApiError(error), 'error', { duration: 7000 });
    }
  });
}
