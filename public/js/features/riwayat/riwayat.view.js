import { KECAMATAN } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { fmt, rupiah } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { refresh } from '../../core/router.js';
import { importMaxRows, isAdmin } from '../../core/session.js';
import { bindPrintButtons, notify, printButtonHtml } from '../../core/ui.js';
import { bindYearLockBanner, isYearLocked, loadYears, yearLockBannerHtml } from '../../core/year.js';
import { importData } from '../io/io.api.js';
import { readWithQuestions, showImportErrorFallback, showImportPreviewDialog } from '../io/io.dialog.js';
import { IO_SCHEMA } from '../io/io.schema.js';
import { downloadRiwayatXlsx, readRiwayatXlsx } from './riwayat.xlsx.js';
import { listRiwayat } from './riwayat.api.js';
import { bindRiwayatCard } from './riwayat.card.js';
import { detailHash, fotoBadge, kondisiRiwayat } from './riwayat.model.js';
import './riwayat.print.js';

const PAGE_SIZE = 50;
const filters = { search: '', tahun: '', kecamatan: '', jenis: '', objek: '', sort: 'tahun-desc', page: 1 };

const options = (items, current) => items
  .map((item) => `<option value="${esc(item)}" ${String(item) === String(current) ? 'selected' : ''}>${esc(item)}</option>`)
  .join('');

const sorters = {
  'tahun-desc': (a, b) => b.tahun - a.tahun || b.id - a.id,
  'tahun-asc': (a, b) => a.tahun - b.tahun || a.id - b.id,
  'nilai-desc': (a, b) => b.nilai - a.nilai,
  'panjang-desc': (a, b) => b.panjang - a.panjang,
};

const matches = (x) => {
  const q = filters.search.trim().toLowerCase();
  if (q && !`${x.objek_nama} ${x.jenis} ${x.lokasi} ${x.uraian} ${x.kecamatan}`.toLowerCase().includes(q)) return false;
  return (!filters.tahun || x.tahun === Number(filters.tahun))
    && (!filters.kecamatan || x.kecamatan === filters.kecamatan)
    && (!filters.jenis || x.jenis === filters.jenis)
    && (!filters.objek || x.objek === filters.objek);
};

const buildReportHash = () => {
  const params = new URLSearchParams();
  if (filters.tahun) params.set('tahun', filters.tahun);
  if (filters.kecamatan) params.set('kecamatan', filters.kecamatan);
  if (filters.objek) params.set('objek', filters.objek);
  if (filters.jenis) params.set('jenis', filters.jenis);
  if (filters.search.trim()) params.set('q', filters.search.trim());
  const qs = params.toString();
  return qs ? `#riw/laporan?${qs}` : '#riw/laporan';
};

const row = (x) => {
  const canEdit = isAdmin() && !isYearLocked(x.tahun);
  return `
  <tr data-go="${esc(detailHash(x))}" tabindex="0"><td>${x.tahun}<td>${({ ruas: 'Jalan', jbt: 'Jembatan', trotoar: 'Trotoar' })[x.objek]}
  <td><b>${esc(x.objek_nama)}</b><div class="mut">${esc(x.kecamatan)}</div><td>${esc(x.jenis)}
  <td>${esc(x.lokasi)}<td class="num">${x.objek === 'ruas' ? `${fmt(x.panjang)} km` : '—'}
  <td>${kondisiRiwayat(x)}<td>${rupiah(x.nilai)}
  <td>${fotoBadge(x)}
  <td class="no-print riw-aksi"><button type="button" class="sm" data-print-kegiatan="${x.id}">Cetak PDF</button><a href="#riw/laporan/${x.id}">Lihat</a>${canEdit ? `<a href="#riw/edit/${x.id}">Ubah</a>` : ''}</tr>`;
};

export async function riwayatView() {
  const [items] = await Promise.all([listRiwayat(), loadYears()]);
  const years = [...new Set(items.map((x) => x.tahun))].sort((a, b) => b - a);
  const allJenis = [...new Set(items.map((x) => x.jenis))].sort((a, b) => a.localeCompare(b, 'id'));
  const selectedYearLocked = filters.tahun && isYearLocked(Number(filters.tahun));

  page('riw', 'Kegiatan', 'Catat kegiatan, lampirkan foto dokumentasi, dan cetak laporan PDF per kegiatan', `
    <div id="riw-lock-wrap">${selectedYearLocked ? yearLockBannerHtml(Number(filters.tahun)) : ''}</div>
    <div class="bar list-filter list-filter-dok no-print">
      <input id="rs" type="search" aria-label="Cari kegiatan" placeholder="Cari nama, lokasi, uraian..." value="${esc(filters.search)}">
      <select id="ry" aria-label="Tahun"><option value="">Semua tahun</option>${options(years, filters.tahun)}</select>
      <select id="rc" aria-label="Kecamatan"><option value="">Semua kecamatan</option>${options(KECAMATAN, filters.kecamatan)}</select>
      <select id="rj" aria-label="Jenis kegiatan"><option value="">Semua jenis</option>${options(allJenis, filters.jenis)}</select>
      <select id="rtp" aria-label="Objek"><option value="">Semua objek</option>
        <option value="ruas" ${filters.objek === 'ruas' ? 'selected' : ''}>Jalan</option>
        <option value="jbt" ${filters.objek === 'jbt' ? 'selected' : ''}>Jembatan</option>
        <option value="trotoar" ${filters.objek === 'trotoar' ? 'selected' : ''}>Trotoar</option></select>
      <select id="rsort" aria-label="Urutkan">
        <option value="tahun-desc" ${filters.sort === 'tahun-desc' ? 'selected' : ''}>Terbaru</option>
        <option value="tahun-asc" ${filters.sort === 'tahun-asc' ? 'selected' : ''}>Terlama</option>
        <option value="nilai-desc" ${filters.sort === 'nilai-desc' ? 'selected' : ''}>Nilai terbesar</option>
        <option value="panjang-desc" ${filters.sort === 'panjang-desc' ? 'selected' : ''}>Terpanjang</option>
      </select>
    </div>
    <div class="acts no-print" style="margin-top:0">
      <a id="riw-report-btn" class="btn" href="${esc(buildReportHash())}">Rekap PDF</a>
      <button id="riw-export" type="button" class="w">Ekspor Excel</button>
      ${isAdmin() ? '<label class="btn w" for="riw-file">Impor Excel / CSV</label><input id="riw-file" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>' : ''}
      ${printButtonHtml('Cetak Tabel')}
      ${isAdmin() ? '<a class="btn" href="#riw/new">+ Tambah Kegiatan</a>' : ''}
    </div>
    <div id="rk" class="card"></div>`);

  bindPrintButtons();

  const syncReportHref = () => {
    const btn = $('#riw-report-btn');
    if (btn) btn.setAttribute('href', buildReportHash());
  };

  const draw = () => {
    syncReportHref();
    const rows = items.filter(matches).sort(sorters[filters.sort] ?? sorters['tahun-desc']);
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (filters.page > totalPages) filters.page = totalPages;
    const start = (filters.page - 1) * PAGE_SIZE;
    const paged = rows.slice(start, start + PAGE_SIZE);

    $('#rk').innerHTML = `
      <table><tr><th>Tahun<th>Objek<th>Nama<th>Jenis kegiatan<th>Lokasi<th class="num">Panjang<th>Kondisi<th>Nilai<th>Foto<th class="no-print">Aksi</tr>
      ${paged.map(row).join('') || '<tr><td colspan="10" class="mut">Belum ada data kegiatan yang cocok</tr>'}</table>
      <div class="pager no-print">
        <span class="mut">Menampilkan ${paged.length} dari ${rows.length} catatan kegiatan. Klik baris untuk melihat aset, atau <b>Cetak PDF</b> untuk langsung mencetak satu kegiatan beserta fotonya.</span>
        <div class="pager-controls">
          <button type="button" class="w sm" id="riw-prev" ${filters.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
          <span class="mut">Hal ${filters.page}/${totalPages}</span>
          <button type="button" class="w sm" id="riw-next" ${filters.page >= totalPages ? 'disabled' : ''}>Berikutnya &rarr;</button>
        </div>
      </div>`;

    $('#riw-prev')?.addEventListener('click', () => { filters.page--; draw(); });
    $('#riw-next')?.addEventListener('click', () => { filters.page++; draw(); });
  };

  let timer = null;
  $('#rs').addEventListener('input', (event) => {
    clearTimeout(timer);
    const val = event.target.value;
    timer = setTimeout(() => { filters.search = val; filters.page = 1; draw(); }, 180);
  });
  [['ry', 'tahun'], ['rc', 'kecamatan'], ['rj', 'jenis'], ['rtp', 'objek'], ['rsort', 'sort']].forEach(([id, key]) => {
    $('#' + id).addEventListener('change', (event) => {
      filters[key] = event.target.value;
      filters.page = 1;
      if (key === 'tahun') {
        const wrap = $('#riw-lock-wrap');
        if (wrap) {
          wrap.innerHTML = filters.tahun && isYearLocked(Number(filters.tahun)) ? yearLockBannerHtml(Number(filters.tahun)) : '';
          bindYearLockBanner();
        }
      }
      draw();
    });
  });
  $('#riw-export').addEventListener('click', () => {
    downloadRiwayatXlsx(items.filter(matches));
  });
  if (isAdmin()) {
    $('#riw-file').addEventListener('change', async (event) => {
      const input = event.target;
      const file = input.files[0];
      if (!file) return;
      let parsed = null;
      try {
        parsed = await readWithQuestions((options) => readRiwayatXlsx(file, { maxRows: importMaxRows(), ...options }));
        if (!parsed) return;
        const dryRunResult = await importData('riwayat', parsed.rows, parsed.columns, null, { dryRun: true });
        const confirmed = await showImportPreviewDialog({
          title: 'Kegiatan',
          parsed,
          dryRunResult,
          schema: IO_SCHEMA.riwayat,
        });
        if (!confirmed) return;

        const result = await importData('riwayat', parsed.rows, parsed.columns, null);
        const syncNote = result.synced_assets ? ` · ${result.synced_assets} data aset otomatis diperbarui` : '';
        notify(
          `${result.processed} baris kegiatan berhasil diimpor (${result.baru ?? 0} baru, ${result.diperbarui ?? 0} diperbarui${syncNote}).`,
          'success',
        );
        await refresh();
      } catch (error) {
        await showImportErrorFallback(error, 'Kegiatan', parsed, IO_SCHEMA.riwayat);
      } finally {
        input.value = '';
      }
    });
  }
  draw();
  bindRiwayatCard();
  bindYearLockBanner();
}
