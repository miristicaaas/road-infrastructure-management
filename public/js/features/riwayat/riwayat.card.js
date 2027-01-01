import { esc } from '../../core/dom.js';
import { fmt, rupiah } from '../../core/format.js';
import { refresh } from '../../core/router.js';
import { isAdmin } from '../../core/session.js';
import { confirmDialog, formatApiError, notify } from '../../core/ui.js';
import { isYearLocked } from '../../core/year.js';
import { deleteRiwayat } from './riwayat.api.js';
import { fotoBadge, kondisiRiwayat } from './riwayat.model.js';
import './riwayat.print.js';

const row = (x, isRuas) => {
  const locked = isYearLocked(x.tahun);
  const reportLink = `<button type="button" class="sm" data-print-kegiatan="${x.id}">Cetak PDF</button><a href="#riw/laporan/${x.id}">Lihat</a>`;
  const adminActions = !isAdmin()
    ? ''
    : locked
      ? '<span class="mut">Terkunci</span>'
      : `<a href="#riw/edit/${x.id}">Ubah</a><a href="#" data-delete-riwayat="${x.id}" data-label="${esc(x.jenis)} (${x.tahun})">Hapus</a>`;
  const badge = x.foto.length ? fotoBadge(x) : '';
  return `
  <tr><td>${x.tahun}<td>${esc(x.jenis)}
  <td>${esc(x.lokasi)}${x.uraian ? `<div class="mut">${esc(x.uraian)}</div>` : ''}${x.jumlah_dokumen ? `<div class="mut">${x.jumlah_dokumen} dokumen terlampir</div>` : ''}${badge ? `<div style="margin-top:4px">${badge}</div>` : ''}
  ${isRuas ? `<td class="num">${fmt(x.panjang)} km` : ''}
  <td>${kondisiRiwayat(x)}<td>${rupiah(x.nilai)}
  <td class="no-print riw-aksi">${reportLink}${adminActions}</tr>`;
};

/** Kartu kegiatan pada halaman detail ruas, jembatan, atau trotoar. */
export function riwayatCard(objek, ref, items, panjangObjek, year = null) {
  const isRuas = objek === 'ruas';
  const totalKm = items.reduce((sum, x) => sum + x.panjang, 0);
  const newHref = `#riw/new/${objek}/${esc(ref)}${year ? `/${year}` : ''}`;
  const reportParams = new URLSearchParams({ objek });
  if (year) reportParams.set('tahun', String(year));
  const lockedYear = year ? isYearLocked(year) : false;
  return `
    <div class="card"><div class="top"><h3>Kegiatan (${items.length})</h3>
      <div class="no-print">
        ${items.length ? `<a class="btn w" href="#riw/laporan?${reportParams.toString()}">Rekap PDF</a>` : ''}
        ${isAdmin() && !lockedYear ? `<a class="btn" href="${newHref}">+ Tambah Kegiatan</a>` : ''}
      </div></div>
      <table><tr><th>Tahun<th>Jenis kegiatan<th>Lokasi / uraian${isRuas ? '<th class="num">Panjang' : ''}<th>Kondisi<th>Nilai<th class="no-print">Aksi</tr>
      ${items.map((x) => row(x, isRuas)).join('') || '<tr><td colspan="7" class="mut">Belum ada catatan kegiatan</tr>'}</table>
      ${isRuas && items.length ? `<p class="mut">Total panjang yang pernah ditangani: ${fmt(totalKm)} km (dari ${fmt(panjangObjek)} km panjang ruas). Perubahan kondisi dari kegiatan otomatis terhubung ke data kondisi ruas tahun terkait.</p>` : ''}
    </div>`;
}

export function bindRiwayatCard() {
  document.querySelectorAll('[data-delete-riwayat]').forEach((link) => {
    link.addEventListener('click', async (event) => {
      event.preventDefault();
      const label = link.dataset.label || 'catatan kegiatan ini';
      const ok = await confirmDialog({
        title: 'Hapus Data Kegiatan',
        message: `Hapus kegiatan "${label}"?`,
        detail: 'Seluruh foto dokumentasi yang terkait akan ikut dihapus. Jika kegiatan ini mengubah kondisi Ruas Jalan, Jembatan, atau Trotoar, perubahan kondisi tersebut akan dikembalikan secara otomatis.',
        confirmText: 'Ya, Hapus',
        danger: true,
      });
      if (!ok) return;
      try {
        const res = await deleteRiwayat(link.dataset.deleteRiwayat);
        const syncMsg = res?.sync?.summary ? ` ${res.sync.summary}` : '';
        notify(`Data kegiatan berhasil dihapus.${syncMsg}`, 'success', { duration: 6000 });
        await refresh();
      } catch (error) {
        notify(formatApiError(error), 'error', { duration: 7000 });
      }
    });
  });
}
