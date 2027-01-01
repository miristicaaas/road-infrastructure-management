import { $, esc } from '../../core/dom.js';
import { page } from '../../core/layout.js';
import { refresh } from '../../core/router.js';
import { isAdmin } from '../../core/session.js';
import { bindPrintButtons, confirmDialog, formatApiError, notify, printButtonHtml } from '../../core/ui.js';
import { deleteDokumen, listDokumen, listKategoriDokumen } from './dokumen.api.js';
import { aksiDokumen, bindBukaDokumen, judulDokumen, tanggalDokumen } from './dokumen.model.js';

const PAGE_SIZE = 50;
const filters = { search: '', kategori: '', objek: '', tahun: '', sort: 'tanggal-desc', page: 1 };

const docYear = (d) => (d.tanggal ? String(d.tanggal).slice(0, 4) : (d.objek === 'trotoar' ? String(d.ref).split(':')[0] : ''));
const ownerHref = (d) => (d.objek === 'trotoar' ? `trotoar/${String(d.ref).replace(':', '/')}` : `${d.objek}/${d.ref}`);

const sorters = {
  'tanggal-desc': (a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')) || b.id - a.id,
  'tanggal-asc': (a, b) => String(a.tanggal || '').localeCompare(String(b.tanggal || '')) || a.id - b.id,
  'judul-asc': (a, b) => a.judul.localeCompare(b.judul, 'id'),
  'kategori-asc': (a, b) => a.kategori.localeCompare(b.kategori, 'id'),
};

const matches = (d) => `${d.judul} ${d.nomor} ${d.objek_nama}`.toLowerCase().includes(filters.search.toLowerCase())
  && (!filters.kategori || d.kategori === filters.kategori)
  && (!filters.objek || d.objek === filters.objek)
  && (!filters.tahun || docYear(d) === filters.tahun);

const row = (d) => `
  <tr><td>${esc(d.kategori)}<td>${judulDokumen(d)}
  <td><a href="#${esc(ownerHref(d))}">${esc(d.objek_nama)}</a><div class="mut">${esc(d.kecamatan || '')}</div>
  <td>${tanggalDokumen(d)}<td>${esc(d.riwayat_label ?? '—')}<td class="no-print">${aksiDokumen(d)}</tr>`;

export async function dokumenView() {
  const [items, kategori] = await Promise.all([listDokumen(), listKategoriDokumen()]);
  if (!kategori.includes(filters.kategori)) filters.kategori = '';
  const years = [...new Set(items.map(docYear).filter(Boolean))].sort((a, b) => b.localeCompare(a));

  page('dok', 'Dokumen', 'Kontrak dan dokumen pendukung jalan, jembatan, dan trotoar', `
    <div class="bar list-filter list-filter-dok no-print">
      <input id="ds" type="search" aria-label="Cari dokumen" placeholder="Cari judul, nomor, atau nama aset" value="${esc(filters.search)}">
      <select id="dy" aria-label="Tahun"><option value="">Semua tahun</option>
        ${years.map((y) => `<option value="${esc(y)}" ${y === filters.tahun ? 'selected' : ''}>${esc(y)}</option>`).join('')}</select>
      <select id="dk" aria-label="Kategori"><option value="">Semua kategori</option>
        ${kategori.map((k) => `<option value="${esc(k)}" ${k === filters.kategori ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
      <select id="dt" aria-label="Objek"><option value="">Semua aset</option>
        <option value="ruas" ${filters.objek === 'ruas' ? 'selected' : ''}>Jalan</option>
        <option value="jbt" ${filters.objek === 'jbt' ? 'selected' : ''}>Jembatan</option>
        <option value="trotoar" ${filters.objek === 'trotoar' ? 'selected' : ''}>Trotoar</option></select>
      <select id="dsort" aria-label="Urutkan">
        <option value="tanggal-desc" ${filters.sort === 'tanggal-desc' ? 'selected' : ''}>Terbaru</option>
        <option value="tanggal-asc" ${filters.sort === 'tanggal-asc' ? 'selected' : ''}>Terlama</option>
        <option value="judul-asc" ${filters.sort === 'judul-asc' ? 'selected' : ''}>Judul A–Z</option>
        <option value="kategori-asc" ${filters.sort === 'kategori-asc' ? 'selected' : ''}>Kategori</option>
      </select>
      <div class="act-cell">
        ${printButtonHtml('Cetak')}
        ${isAdmin() ? '<a class="btn" href="#dok/new">+ Tambah</a>' : ''}
      </div>
    </div><div id="dl" class="card"></div>`);

  bindPrintButtons();

  const draw = () => {
    const rows = items.filter(matches).sort(sorters[filters.sort] ?? sorters['tanggal-desc']);
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (filters.page > totalPages) filters.page = totalPages;
    const start = (filters.page - 1) * PAGE_SIZE;
    const paged = rows.slice(start, start + PAGE_SIZE);

    $('#dl').innerHTML = `
      <table><tr><th>Kategori<th>Judul / nomor<th>Milik<th>Tanggal<th>Terkait kegiatan<th class="no-print"></tr>
      ${paged.map(row).join('') || '<tr><td colspan="6" class="mut">Belum ada dokumen yang cocok</tr>'}</table>
      <div class="pager no-print">
        <span class="mut">Menampilkan ${paged.length} dari ${rows.length} dokumen.</span>
        <div class="pager-controls">
          <button type="button" class="w sm" id="dok-prev" ${filters.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
          <span class="mut">Hal ${filters.page}/${totalPages}</span>
          <button type="button" class="w sm" id="dok-next" ${filters.page >= totalPages ? 'disabled' : ''}>Berikutnya &rarr;</button>
        </div>
      </div>`;

    $('#dok-prev')?.addEventListener('click', () => { filters.page--; draw(); });
    $('#dok-next')?.addEventListener('click', () => { filters.page++; draw(); });
    bindBukaDokumen($('#dl'));
    $('#dl').querySelectorAll('[data-delete-dokumen]').forEach((link) => link.addEventListener('click', async (event) => {
      event.preventDefault();
      const ok = await confirmDialog({
        title: 'Hapus Dokumen',
        message: `Hapus dokumen "${link.dataset.judul}"?`,
        confirmText: 'Ya, Hapus',
        danger: true,
      });
      if (!ok) return;
      try {
        await deleteDokumen(link.dataset.deleteDokumen);
        notify('Dokumen berhasil dihapus.', 'success');
        await refresh();
      } catch (error) {
        notify(formatApiError(error), 'error');
      }
    }));
  };

  let timer = null;
  $('#ds').addEventListener('input', (event) => {
    clearTimeout(timer);
    const val = event.target.value;
    timer = setTimeout(() => { filters.search = val; filters.page = 1; draw(); }, 180);
  });
  [['dy', 'tahun'], ['dk', 'kategori'], ['dt', 'objek'], ['dsort', 'sort']].forEach(([id, key]) => {
    $('#' + id).addEventListener('change', (event) => { filters[key] = event.target.value; filters.page = 1; draw(); });
  });
  draw();
}
