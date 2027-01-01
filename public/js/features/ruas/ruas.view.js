import { AKSES, KECAMATAN, KONDISI, KONDISI_CLASS, PERKERASAN } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { dominantKondisi, dominantPerkerasan, fmt, pill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { isAdmin } from '../../core/session.js';
import { bindPrintButtons, printButtonHtml } from '../../core/ui.js';
import { bindYearLockBanner, getActiveYear, isYearLocked, loadYears, yearLockBannerHtml, yearOptionLabel } from '../../core/year.js';
import { listRuas } from './ruas.api.js';

const PAGE_SIZE = 50;
const filters = {
  search: '',
  kecamatan: '',
  kondisi: '',
  akses: '',
  perkerasan: '',
  minPanjang: '',
  maxPanjang: '',
  sort: 'id-asc',
  tanpaKoordinat: false,
  lhrKosong: false,
  page: 1,
};

const options = (items, selected) => items
  .map(([value, label]) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`)
  .join('');

const sorters = {
  'id-asc': (a, b) => a.id - b.id,
  'nama-asc': (a, b) => a.nama.localeCompare(b.nama, 'id'),
  'panjang-desc': (a, b) => b.panjang - a.panjang,
  'panjang-asc': (a, b) => a.panjang - b.panjang,
  'kondisi-desc': (a, b) => dominantKondisi(b.kondisi) - dominantKondisi(a.kondisi),
};

const matches = (r) => {
  const q = filters.search.trim().toLowerCase();
  if (q && !`${r.id} ${r.nama} ${r.kecamatan}`.toLowerCase().includes(q)) return false;
  if (filters.kecamatan && r.kecamatan !== filters.kecamatan) return false;
  if (filters.kondisi !== '' && dominantKondisi(r.kondisi) !== +filters.kondisi) return false;
  if (filters.akses && r.akses !== filters.akses) return false;
  if (filters.perkerasan !== '' && (r.perkerasan[Number(filters.perkerasan)] ?? 0) <= 0) return false;
  if (filters.minPanjang !== '' && r.panjang < Number(filters.minPanjang)) return false;
  if (filters.maxPanjang !== '' && r.panjang > Number(filters.maxPanjang)) return false;
  if (filters.tanpaKoordinat && (r.lat !== null && r.lng !== null)) return false;
  if (filters.lhrKosong && String(r.lhr ?? '').trim() !== '') return false;
  return true;
};

const countActiveFilters = () => [
  filters.search.trim() !== '',
  filters.kecamatan !== '',
  filters.kondisi !== '',
  filters.akses !== '',
  filters.perkerasan !== '',
  filters.minPanjang !== '',
  filters.maxPanjang !== '',
  filters.tanpaKoordinat,
  filters.lhrKosong,
].filter(Boolean).length;

const row = (r, index, year) => {
  const k = dominantKondisi(r.kondisi);
  const perkerasan = dominantPerkerasan(r.perkerasan);
  return `<tr data-go="ruas/${year}/${r.id}" tabindex="0">
    <td class="n">${index + 1}</td><td><b>${esc(r.nama)}</b></td><td>${esc(r.kecamatan)}</td>
    <td class="num">${fmt(r.panjang)} km</td><td class="num">${fmt(r.lebar)} m</td>
    <td>${perkerasan}</td><td>${pill(KONDISI[k], KONDISI_CLASS[k])}</td></tr>`;
};

function applyQuery(query) {
  const hasQuick = query.has('kecamatan') || query.has('kondisi') || query.has('tanpa_koordinat') || query.has('lhr_kosong');
  if (hasQuick) {
    filters.search = '';
    filters.kecamatan = query.get('kecamatan') ?? '';
    filters.kondisi = query.get('kondisi') ?? '';
    filters.akses = '';
    filters.perkerasan = '';
    filters.minPanjang = '';
    filters.maxPanjang = '';
    filters.tanpaKoordinat = query.get('tanpa_koordinat') === '1';
    filters.lhrKosong = query.get('lhr_kosong') === '1';
    filters.page = 1;
  } else {
    filters.tanpaKoordinat = false;
    filters.lhrKosong = false;
  }
}

export async function ruasView(year = getActiveYear(), query = new URLSearchParams()) {
  applyQuery(query);
  const [{ years }, items] = await Promise.all([loadYears(), listRuas(year)]);

  const activeChips = [];
  if (filters.tanpaKoordinat) activeChips.push('Ruas tanpa koordinat');
  if (filters.lhrKosong) activeChips.push('Ruas LHR belum diisi');

  const locked = isYearLocked(year);

  page('ruas', 'Data Ruas Jalan', `Tahun ${year} · ${items.length} ruas tercatat${locked ? ' · Terkunci' : ''}`, `
    ${yearLockBannerHtml(year)}
    <div class="bar list-filter list-filter-year no-print">
      <select id="qy" aria-label="Pilih tahun data">${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${yearOptionLabel(y)}</option>`).join('')}</select>
      <input id="qs" type="search" aria-label="Cari nama atau nomor ruas" placeholder="Cari nama / no. ruas..." value="${esc(filters.search)}">
      <select id="qc" aria-label="Filter kecamatan"><option value="">Semua kecamatan</option>${options(KECAMATAN.map((k) => [k, k]), filters.kecamatan)}</select>
      <select id="qk" aria-label="Filter kondisi"><option value="">Semua kondisi</option>${options(KONDISI.map((l, i) => [String(i), l]), filters.kondisi)}</select>
      <div class="act-cell">
        ${printButtonHtml('Cetak')}
        ${isAdmin() && !locked ? `<a class="btn" href="#ruas/${year}/new">+ Tambah</a>` : ''}
      </div>
    </div>
    <div class="card filter-extra no-print" style="padding:12px 14px;margin-bottom:14px">
      <div class="filter-extra-grid">
        <select id="qa" aria-label="Filter akses"><option value="">Semua akses</option>${options(AKSES.map((a) => [a, `Akses ${a}`]), filters.akses)}</select>
        <select id="qp" aria-label="Filter perkerasan"><option value="">Semua perkerasan</option>${options(PERKERASAN.map((p, i) => [String(i), p]), filters.perkerasan)}</select>
        <input id="qmin" type="number" step="0.1" min="0" aria-label="Panjang minimal (km)" placeholder="Min km" value="${esc(filters.minPanjang)}">
        <input id="qmax" type="number" step="0.1" min="0" aria-label="Panjang maksimal (km)" placeholder="Maks km" value="${esc(filters.maxPanjang)}">
        <select id="qsort" aria-label="Urutkan">
          <option value="id-asc" ${filters.sort === 'id-asc' ? 'selected' : ''}>Urut: No. Ruas</option>
          <option value="nama-asc" ${filters.sort === 'nama-asc' ? 'selected' : ''}>Urut: Nama A–Z</option>
          <option value="panjang-desc" ${filters.sort === 'panjang-desc' ? 'selected' : ''}>Urut: Terpanjang</option>
          <option value="panjang-asc" ${filters.sort === 'panjang-asc' ? 'selected' : ''}>Urut: Terpendek</option>
          <option value="kondisi-desc" ${filters.sort === 'kondisi-desc' ? 'selected' : ''}>Urut: Terparah</option>
        </select>
        <button type="button" class="w sm" id="q-reset">Reset Filter <span id="q-count"></span></button>
      </div>
    </div>
    ${activeChips.length ? `<div class="filter-chip-bar no-print">
      <span>Filter aktif: ${activeChips.map((c) => `<b>${esc(c)}</b>`).join(' · ')}</span>
      <a href="#ruas/${year}">Tampilkan semua ruas ${year}</a>
    </div>` : ''}
    <div class="card" id="tb"></div>`);

  bindPrintButtons();
  bindYearLockBanner();

  const draw = () => {
    const activeCount = countActiveFilters();
    const countEl = $('#q-count');
    if (countEl) countEl.textContent = activeCount > 0 ? `(${activeCount})` : '';

    const rows = items.filter(matches).sort(sorters[filters.sort] ?? sorters['id-asc']);
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (filters.page > totalPages) filters.page = totalPages;
    const start = (filters.page - 1) * PAGE_SIZE;
    const paged = rows.slice(start, start + PAGE_SIZE);

    const emptyMsg = items.length === 0
      ? `Belum ada data ruas jalan pada tahun ${year}. ${isAdmin() ? 'Gunakan "+ Tambah" atau menu Ekspor / Impor.' : ''}`
      : 'Tidak ada ruas yang cocok dengan filter saat ini.';

    $('#tb').innerHTML = `
      <table><tr><th class="n">No.<th>Nama ruas<th>Kecamatan<th class="num">Panjang<th class="num">Lebar<th>Perkerasan<th>Kondisi</tr>
      ${paged.map((item, idx) => row(item, start + idx, year)).join('')
        || `<tr><td colspan="7" class="mut">${emptyMsg}</td></tr>`}</table>
      <div class="pager no-print">
        <span class="mut">Menampilkan ${paged.length} dari ${rows.length} ruas (tahun ${year}). Klik baris untuk detail.</span>
        <div class="pager-controls">
          <button type="button" class="w sm" id="ruas-prev" ${filters.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
          <span class="mut">Hal ${filters.page}/${totalPages}</span>
          <button type="button" class="w sm" id="ruas-next" ${filters.page >= totalPages ? 'disabled' : ''}>Berikutnya &rarr;</button>
        </div>
      </div>`;

    $('#ruas-prev')?.addEventListener('click', () => { filters.page--; draw(); });
    $('#ruas-next')?.addEventListener('click', () => { filters.page++; draw(); });
  };

  let timer = null;
  $('#qy').addEventListener('change', (event) => { filters.page = 1; location.hash = `ruas/${event.target.value}`; });
  $('#qs').addEventListener('input', (event) => {
    clearTimeout(timer);
    const val = event.target.value;
    timer = setTimeout(() => { filters.search = val; filters.page = 1; draw(); }, 180);
  });
  [['qc', 'kecamatan'], ['qk', 'kondisi'], ['qa', 'akses'], ['qp', 'perkerasan'], ['qmin', 'minPanjang'], ['qmax', 'maxPanjang'], ['qsort', 'sort']]
    .forEach(([id, key]) => {
      $('#' + id).addEventListener('input', (event) => {
        filters[key] = event.target.value;
        filters.page = 1;
        draw();
      });
    });

  $('#q-reset').addEventListener('click', () => {
    Object.assign(filters, {
      search: '', kecamatan: '', kondisi: '', akses: '', perkerasan: '',
      minPanjang: '', maxPanjang: '', sort: 'id-asc', tanpaKoordinat: false, lhrKosong: false, page: 1,
    });
    location.hash = `ruas/${year}`;
  });
  draw();
}
