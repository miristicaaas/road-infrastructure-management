import { KECAMATAN, KONDISI } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { fmt, kondisiPill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { isAdmin } from '../../core/session.js';
import { bindPrintButtons, printButtonHtml } from '../../core/ui.js';
import { bindYearLockBanner, getActiveYear, isYearLocked, loadYears, setActiveYear, yearLockBannerHtml, yearOptionLabel } from '../../core/year.js';
import { listTrotoar } from './trotoar.api.js';
import { trotoarDetailView } from './trotoar.detail.js';
import { trotoarFormView } from './trotoar.form.js';

const PAGE_SIZE = 50;
const filters = { tahun: '', kecamatan: '', kondisi: '', search: '', sort: 'no-asc', page: 1 };

const options = (values, selected) => values
  .map((value) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(value)}</option>`)
  .join('');

const sorters = {
  'no-asc': (a, b) => Number(a.tahun) - Number(b.tahun) || Number(a.no) - Number(b.no),
  'tahun-desc': (a, b) => Number(b.tahun) - Number(a.tahun) || Number(a.no) - Number(b.no),
  'jalan-asc': (a, b) => a.jalan.localeCompare(b.jalan, 'id'),
  'panjang-desc': (a, b) => (Number(b.panjang ?? -1)) - (Number(a.panjang ?? -1)),
  'kondisi-desc': (a, b) => Number(b.kondisi ?? 0) - Number(a.kondisi ?? 0) || Number(a.no) - Number(b.no),
};

export async function trotoarView(params = [], query = new URLSearchParams()) {
  if (query.has('kondisi')) {
    filters.kondisi = query.get('kondisi') ?? '';
    filters.page = 1;
  }
  if (query.has('kecamatan')) {
    filters.kecamatan = query.get('kecamatan') ?? '';
    filters.page = 1;
  }

  const [items, { years: registeredYears }] = await Promise.all([listTrotoar(), loadYears()]);
  const isAllYears = params[0] === 'semua';
  const routeYear = /^\d{1,5}$/.test(params[0] ?? '') ? Number(params[0]) : null;
  const dataYears = items.map((item) => Number(item.tahun));
  const years = [...new Set([...registeredYears, ...dataYears])].sort((a, b) => b - a);
  const preferred = getActiveYear();
  const year = isAllYears
    ? 'semua'
    : (routeYear ?? (Number(filters.tahun) || (years.includes(preferred) ? preferred : years[0]) || preferred));

  if (typeof year === 'number' && registeredYears.includes(year)) {
    setActiveYear(year);
  }

  if (params[1] === 'new' && typeof year === 'number') {
    return trotoarFormView({ year, items });
  }
  if (params[2] === 'edit' && typeof year === 'number') {
    const existing = items.find((item) => Number(item.tahun) === year && Number(item.no) === Number(params[1]));
    if (!existing) {
      alert('Data trotoar tidak ditemukan.');
      location.hash = `trotoar/${year}`;
      return;
    }
    return trotoarFormView({ year, items, existing });
  }
  if (params[1] && /^\d+$/.test(params[1]) && typeof year === 'number') {
    return trotoarDetailView(year, Number(params[1]));
  }

  const yearOptions = typeof year === 'number' ? [...new Set([...years, year])].sort((a, b) => b - a) : years;
  filters.tahun = String(year);
  const addYear = typeof year === 'number' ? year : (years[0] ?? preferred);
  const locked = typeof year === 'number' && isYearLocked(year);

  page('trotoar', 'Trotoar', year === 'semua' ? 'Data trotoar seluruh tahun' : `Data trotoar tahun ${year}${locked ? ' · Terkunci' : ''}`, `
    ${typeof year === 'number' ? yearLockBannerHtml(year) : ''}
    <div class="bar list-filter list-filter-dok no-print">
      <select id="ty" aria-label="Tahun">
        <option value="semua" ${year === 'semua' ? 'selected' : ''}>Semua tahun</option>
        ${yearOptions.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${yearOptionLabel(y)}</option>`).join('')}
      </select>
      <input id="ts" type="search" aria-label="Cari jalan atau kegiatan" placeholder="Cari jalan atau kegiatan..." value="${esc(filters.search)}">
      <select id="tc" aria-label="Kecamatan"><option value="">Semua kecamatan</option>${options(KECAMATAN, filters.kecamatan)}</select>
      <select id="tkd" aria-label="Filter kondisi">
        <option value="">Semua kondisi</option>
        ${KONDISI.map((label, i) => `<option value="${i}" ${String(i) === filters.kondisi ? 'selected' : ''}>${esc(label)}</option>`).join('')}
      </select>
      <select id="tsort" aria-label="Urutkan">
        <option value="no-asc" ${filters.sort === 'no-asc' ? 'selected' : ''}>Urut: No. urut</option>
        <option value="tahun-desc" ${filters.sort === 'tahun-desc' ? 'selected' : ''}>Urut: Tahun terbaru</option>
        <option value="jalan-asc" ${filters.sort === 'jalan-asc' ? 'selected' : ''}>Urut: Nama jalan</option>
        <option value="panjang-desc" ${filters.sort === 'panjang-desc' ? 'selected' : ''}>Urut: Terpanjang</option>
        <option value="kondisi-desc" ${filters.sort === 'kondisi-desc' ? 'selected' : ''}>Urut: Kondisi terparah</option>
      </select>
      <div class="act-cell">
        ${printButtonHtml('Cetak')}
        ${isAdmin() && !isYearLocked(addYear) ? `<a class="btn" href="#trotoar/${addYear}/new">+ Tambah</a>` : ''}
      </div>
    </div>
    <div id="tk" class="card"></div>`);

  bindPrintButtons();
  bindYearLockBanner();

  const draw = () => {
    const q = filters.search.trim().toLowerCase();
    const rows = items
      .filter((item) => (year === 'semua' || Number(item.tahun) === year)
        && (!filters.kecamatan || item.kecamatan === filters.kecamatan)
        && (filters.kondisi === '' || Number(item.kondisi ?? 0) === Number(filters.kondisi))
        && (!q || `${item.jalan} ${item.kegiatan} ${item.kecamatan}`.toLowerCase().includes(q)))
      .sort(sorters[filters.sort] ?? sorters['no-asc']);

    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (filters.page > totalPages) filters.page = totalPages;
    const start = (filters.page - 1) * PAGE_SIZE;
    const paged = rows.slice(start, start + PAGE_SIZE);

    const length = rows.reduce((sum, item) => sum + (item.panjang === null ? 0 : Number(item.panjang)), 0);
    const hasLength = rows.some((item) => item.panjang !== null);
    const kondisiCounts = [0, 0, 0, 0];
    rows.forEach((item) => {
      const idx = Math.max(0, Math.min(3, Number(item.kondisi ?? 0)));
      kondisiCounts[idx]++;
    });

    $('#tk').innerHTML = `
      <div class="g3 trotoar-summary">
        <div class="card"><small>Jumlah Kegiatan</small><b>${rows.length}</b></div>
        <div class="card"><small>Total Panjang Terdata</small><b>${hasLength ? `${fmt(length)} m` : '—'}</b></div>
        <div class="card"><small>Status Kondisi Trotoar</small>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
            ${KONDISI.map((_, i) => `<span>${kondisiPill(i)} <b>${kondisiCounts[i]}</b></span>`).join('')}
          </div>
        </div>
      </div>
      <table><tr>${year === 'semua' ? '<th>Tahun</th>' : ''}<th>No</th><th>Jalan</th><th>Kecamatan</th><th>Kegiatan</th><th class="num">Panjang (m)</th><th>Lebar</th><th>Kondisi</th>${isAdmin() ? '<th class="no-print">Aksi</th>' : ''}</tr>
      ${paged.map((item) => {
        const rowLocked = isYearLocked(item.tahun);
        const actionCell = isAdmin()
          ? `<td class="no-print">${rowLocked ? '<span class="mut">Terkunci</span>' : `<a href="#trotoar/${item.tahun}/${item.no}/edit">Ubah</a>`}</td>`
          : '';
        return `
        <tr data-go="trotoar/${item.tahun}/${item.no}" tabindex="0">
          ${year === 'semua' ? `<td>${item.tahun}</td>` : ''}
          <td class="n">${item.no}</td>
          <td><b>${esc(item.jalan)}</b></td>
          <td>${esc(item.kecamatan)}</td>
          <td>${esc(item.kegiatan)}</td>
          <td class="num">${item.panjang === null ? '—' : fmt(item.panjang)}</td>
          <td>${esc(item.lebar || '—')}</td>
          <td>${kondisiPill(item.kondisi ?? 0)}</td>
          ${actionCell}
        </tr>`;
      }).join('')
        || `<tr><td colspan="${(isAdmin() ? 8 : 7) + (year === 'semua' ? 1 : 0)}" class="mut">${
          items.some((item) => year === 'semua' || Number(item.tahun) === year)
            ? 'Belum ada data trotoar yang cocok.'
            : `Belum ada data trotoar${year === 'semua' ? '' : ` pada tahun ${year}`}. ${isAdmin() ? 'Gunakan "+ Tambah" atau menu Ekspor / Impor.' : ''}`
        }</td></tr>`}</table>
      <div class="pager no-print">
        <span class="mut">Menampilkan ${paged.length} dari ${rows.length} data trotoar. Klik baris untuk detail, kegiatan &amp; dokumen.</span>
        <div class="pager-controls">
          <button type="button" class="w sm" id="tr-prev" ${filters.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
          <span class="mut">Hal ${filters.page}/${totalPages}</span>
          <button type="button" class="w sm" id="tr-next" ${filters.page >= totalPages ? 'disabled' : ''}>Berikutnya &rarr;</button>
        </div>
      </div>`;

    $('#tr-prev')?.addEventListener('click', () => { filters.page--; draw(); });
    $('#tr-next')?.addEventListener('click', () => { filters.page++; draw(); });
  };

  let timer = null;
  $('#ty').addEventListener('change', (event) => { filters.page = 1; location.hash = `trotoar/${event.target.value}`; });
  $('#ts').addEventListener('input', (event) => {
    clearTimeout(timer);
    const val = event.target.value;
    timer = setTimeout(() => { filters.search = val; filters.page = 1; draw(); }, 180);
  });
  $('#tc').addEventListener('change', (event) => { filters.kecamatan = event.target.value; filters.page = 1; draw(); });
  $('#tkd').addEventListener('change', (event) => { filters.kondisi = event.target.value; filters.page = 1; draw(); });
  $('#tsort').addEventListener('change', (event) => { filters.sort = event.target.value; filters.page = 1; draw(); });
  draw();
}
