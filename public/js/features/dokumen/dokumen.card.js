import { esc } from '../../core/dom.js';
import { refresh } from '../../core/router.js';
import { isAdmin } from '../../core/session.js';
import { confirmDialog, formatApiError, notify } from '../../core/ui.js';
import { isYearLocked } from '../../core/year.js';
import { deleteDokumen } from './dokumen.api.js';
import { bindFotoCard, fotoCard, isFotoDokumen } from './dokumen.foto.js';
import { aksiDokumen, bindBukaDokumen, judulDokumen, tanggalDokumen } from './dokumen.model.js';

const tabelDokumen = (objek, ref, items, bolehTambah) => `
  <div class="card"><div class="top"><h3>Dokumen (${items.length})</h3>
    ${bolehTambah ? `<a class="btn no-print" href="#dok/new/${objek}/${esc(ref)}">+ Tambah Dokumen</a>` : ''}</div>
    <table><tr><th>Kategori<th>Judul / nomor<th>Tanggal<th>Terkait kegiatan<th class="no-print"></tr>
    ${items.map((d) => `<tr><td>${esc(d.kategori)}<td>${judulDokumen(d)}<td>${tanggalDokumen(d)}<td>${esc(d.riwayat_label ?? '—')}<td class="no-print">${aksiDokumen(d)}</tr>`).join('')
      || '<tr><td colspan="5" class="mut">Belum ada dokumen</tr>'}</table>
  </div>`;

/** Galeri foto dan daftar dokumen pada halaman detail ruas, jembatan, atau trotoar. */
export function dokumenCard(objek, ref, items) {
  const terkunci = objek === 'trotoar' && isYearLocked(Number(String(ref).split(':')[0]));
  const bolehTambah = isAdmin() && !terkunci;
  return fotoCard(objek, ref, items.filter(isFotoDokumen), bolehTambah)
    + tabelDokumen(objek, ref, items.filter((d) => !isFotoDokumen(d)), bolehTambah);
}

export function bindDokumenCard() {
  bindFotoCard();
  bindBukaDokumen();
  document.querySelectorAll('[data-delete-dokumen]').forEach((link) => {
    link.addEventListener('click', async (event) => {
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
    });
  });
}
