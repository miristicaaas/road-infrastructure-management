import { KECAMATAN, KODE_KONDISI_JEMBATAN } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { fmt, kondisiJembatanPill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { isAdmin } from '../../core/session.js';
import { bindPrintButtons, printButtonHtml } from '../../core/ui.js';
import { bindYearLockBanner, getActiveYear, isYearLocked, loadYears, yearLockBannerHtml, yearOptionLabel } from '../../core/year.js';
import { listJembatan } from './jembatan.api.js';

const PAGE_SIZE = 50;
const filters = {
  search: '',
  kecamatan: '',
  kondisi: '',
  ruasFilter: '',
  struktur: '',
  sort: 'no-asc',
  tanpaKoordinat: false,
  tanpaRuas: false,
  page: 1,
};

const sorters = {
  'no-asc': (a, b) => a.no.localeCompare(b.no),
  'nama-asc': (a, b) => a.nama.localeCompare(b.nama, 'id'),
  'panjang-desc': (a, b) => b.panjang - a.panjang,
  'kondisi-desc': (a, b) => Number(b.nilai_kondisi) - Number(a.nilai_kondisi),
};

const matches = (j) => {
  const text = `${j.nama} ${j.no} ${j.ruas} ${j.tipe_struktur || ''}`.toLowerCase();
  if (filters.search && !text.includes(filters.search.toLowerCase())) return false;
  if (filters.kecamatan && j.kecamatan !== filters.kecamatan) return false;
  if (filters.kondisi !== '' && Number(j.nilai_kondisi) !== Number(filters.kondisi)) return false;
  if (filters.ruasFilter === 'with' && (j.ruas_id === null || j.ruas_id === '')) return false;
  if (filters.ruasFilter === 'without' && j.ruas_id !== null && j.ruas_id !== '') return false;
  if (filters.struktur && (j.tipe_struktur || '') !== filters.struktur) return false;
  if (filters.tanpaKoordinat && (j.lat !== null && j.lng !== null)) return false;
  if (filters.tanpaRuas && (j.ruas_id !== null && j.ruas_id !== '')) return false;
  return true;
};

const countActiveFilters = () => [
  filters.search.trim() !== '',
  filters.kecamatan !== '',
  filters.kondisi !== '',
  filters.ruasFilter !== '',
  filters.struktur !== '',
  filters.tanpaKoordinat,
  filters.tanpaRuas,
].filter(Boolean).length;

const row = (j, index, year) => `<tr data-go="jbt/${year}/${esc(j.no)}" tabindex="0">
  <td class="n">${index + 1}</td><td>${esc(j.no)}</td><td><b>${esc(j.nama)}</b></td><td>${esc(j.ruas || '—')}</td>
  <td class="num">${fmt(j.panjang)} m</td><td class="num">${fmt(j.lebar)} m</td><td>${kondisiJembatanPill(j.nilai_kondisi)}</td></tr>`;

function applyQuery(query) {
  const hasQuick = query.has('kecamatan') || query.has('kondisi') || query.has('tanpa_koordinat') || query.has('tanpa_ruas');
  if (hasQuick) {
    filters.search = '';
    filters.kecamatan = query.get('kecamatan') ?? '';
    filters.kondisi = query.get('kondisi') ?? '';
    filters.ruasFilter = '';
    filters.struktur = '';
    filters.tanpaKoordinat = query.get('tanpa_koordinat') === '1';
    filters.tanpaRuas = query.get('tanpa_ruas') === '1';
    filters.page = 1;
  } else {
    filters.tanpaKoordinat = false;
    filters.tanpaRuas = false;
  }
}

export async function jembatanView(year = getActiveYear(), query = new URLSearchParams()) {
  applyQuery(query);
  const [{ years }, items] = await Promise.all([loadYears(), listJembatan(year)]);
  const strukturs = [...new Set(items.map((j) => j.tipe_struktur).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));

  const activeChips = [];
  if (filters.tanpaKoordinat) activeChips.push('Jembatan tanpa koordinat');
  if (filters.tanpaRuas) activeChips.push('Jembatan tanpa ruas');

  const locked = isYearLocked(year);

  page('jbt', 'Data Jembatan', `Tahun ${year} · ${items.length} jembatan tercatat${locked ? ' · Terkunci' : ''}`, `
    ${yearLockBannerHtml(year)}
    <div class="bar list-filter list-filter-year no-print">
      <select id="qy" aria-label="Pilih tahun data">${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${yearOptionLabel(y)}</option>`).join('')}</select>
      <input id="qs" type="search" aria-label="Cari jembatan" placeholder="Cari nama, nomor, atau ruas" value="${esc(filters.search)}">
      <select id="qc" aria-label="Filter kecamatan"><option value="">Semua kecamatan</option>${KECAMATAN.map((k) => `<option value="${esc(k)}" ${k === filters.kecamatan ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
      <select id="qkd" aria-label="Filter kondisi"><option value="">Semua kondisi</option>${KODE_KONDISI_JEMBATAN.map((l, i) => `<option value="${i}" ${String(i) === filters.kondisi ? 'selected' : ''}>${i} - ${esc(l)}</option>`).join('')}</select>
      <div class="act-cell">
        ${printButtonHtml('Cetak')}
        ${isAdmin() && !locked ? `<a class="btn" href="#jbt/${year}/new">+ Tambah</a>` : ''}
      </div>
    </div>
    <div class="card filter-extra no-print" style="padding:12px 14px;margin-bottom:14px">
      <div class="filter-extra-grid">
        <select id="qruas" aria-label="Filter keterkaitan ruas">
          <option value="">Semua (dengan / tanpa ruas)</option>
          <option value="with" ${filters.ruasFilter === 'with' ? 'selected' : ''}>Terhubung ke ruas</option>
          <option value="without" ${filters.ruasFilter === 'without' ? 'selected' : ''}>Tanpa ruas (JPO/khusus)</option>
        </select>
        <select id="qstr" aria-label="Filter tipe struktur"><option value="">Semua tipe struktur</option>${strukturs.map((s) => `<option value="${esc(s)}" ${s === filters.struktur ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
        <select id="qsort" aria-label="Urutkan">
          <option value="no-asc" ${filters.sort === 'no-asc' ? 'selected' : ''}>Urut: Kode Jembatan</option>
          <option value="nama-asc" ${filters.sort === 'nama-asc' ? 'selected' : ''}>Urut: Nama A–Z</option>
          <option value="panjang-desc" ${filters.sort === 'panjang-desc' ? 'selected' : ''}>Urut: Terpanjang</option>
          <option value="kondisi-desc" ${filters.sort === 'kondisi-desc' ? 'selected' : ''}>Urut: Kondisi terparah</option>
        </select>
        <button type="button" class="w sm" id="q-reset">Reset Filter <span id="q-count"></span></button>
      </div>
    </div>
    ${activeChips.length ? `<div class="filter-chip-bar no-print">
      <span>Filter aktif: ${activeChips.map((c) => `<b>${esc(c)}</b>`).join(' · ')}</span>
      <a href="#jbt/${year}">Tampilkan semua jembatan ${year}</a>
    </div>` : ''}
    <div class="card" id="tb"></div>`);

  bindPrintButtons();
  bindYearLockBanner();

  const draw = () => {
    const activeCount = countActiveFilters();
    const countEl = $('#q-count');
    if (countEl) countEl.textContent = activeCount > 0 ? `(${activeCount})` : '';

    const rows = items.filter(matches).sort(sorters[filters.sort] ?? sorters['no-asc']);
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (filters.page > totalPages) filters.page = totalPages;
    const start = (filters.page - 1) * PAGE_SIZE;
    const paged = rows.slice(start, start + PAGE_SIZE);

    const emptyMsg = items.length === 0
      ? `Belum ada data jembatan pada tahun ${year}. ${isAdmin() ? 'Gunakan "+ Tambah" atau menu Ekspor / Impor.' : ''}`
      : 'Tidak ada jembatan yang cocok dengan filter saat ini.';

    $('#tb').innerHTML = `
      <table><tr><th class="n">No.<th>Kode<th>Nama jembatan<th>Ruas<th class="num">Panjang<th class="num">Lebar<th>Kondisi</tr>
      ${paged.map((item, index) => row(item, start + index, year)).join('')
        || `<tr><td colspan="7" class="mut">${emptyMsg}</td></tr>`}</table>
      <div class="pager no-print">
        <span class="mut">Menampilkan ${paged.length} dari ${rows.length} jembatan (tahun ${year}). Klik baris untuk detail.</span>
        <div class="pager-controls">
          <button type="button" class="w sm" id="jbt-prev" ${filters.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
          <span class="mut">Hal ${filters.page}/${totalPages}</span>
          <button type="button" class="w sm" id="jbt-next" ${filters.page >= totalPages ? 'disabled' : ''}>Berikutnya &rarr;</button>
        </div>
      </div>`;

    $('#jbt-prev')?.addEventListener('click', () => { filters.page--; draw(); });
    $('#jbt-next')?.addEventListener('click', () => { filters.page++; draw(); });
  };

  let timer = null;
  $('#qy').addEventListener('change', (event) => { filters.page = 1; location.hash = `jbt/${event.target.value}`; });
  $('#qs').addEventListener('input', (event) => {
    clearTimeout(timer);
    const val = event.target.value;
    timer = setTimeout(() => { filters.search = val; filters.page = 1; draw(); }, 180);
  });
  [['qc', 'kecamatan'], ['qkd', 'kondisi'], ['qruas', 'ruasFilter'], ['qstr', 'struktur'], ['qsort', 'sort']]
    .forEach(([id, key]) => {
      $('#' + id).addEventListener('change', (event) => { filters[key] = event.target.value; filters.page = 1; draw(); });
    });
  $('#q-reset').addEventListener('click', () => {
    Object.assign(filters, {
      search: '', kecamatan: '', kondisi: '', ruasFilter: '', struktur: '',
      sort: 'no-asc', tanpaKoordinat: false, tanpaRuas: false, page: 1,
    });
    location.hash = `jbt/${year}`;
  });
  draw();
}
