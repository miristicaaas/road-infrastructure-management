import { bisaDibuka, bukaBerkas } from '../../core/berkas.js';
import { esc } from '../../core/dom.js';
import { tanggalId, ukuranBerkas } from '../../core/format.js';
import { isAdmin } from '../../core/session.js';
import { berkasUrl } from './dokumen.api.js';

export const KATEGORI_FOTO = 'Foto Dokumentasi';

/** Memasang tautan "Buka" dan foto agar isinya tampil di dalam aplikasi. */
export function bindBukaDokumen(wadah = document) {
  wadah.querySelectorAll('[data-buka-dokumen]').forEach((link) => link.addEventListener('click', (event) => {
    event.preventDefault();
    const id = link.dataset.bukaDokumen;
    bukaBerkas({ url: berkasUrl(id), unduhUrl: berkasUrl(id, true), nama: link.dataset.nama });
  }));
}

export const judulDokumen = (d) => `<b>${esc(d.judul)}</b>
  ${d.nomor ? `<div class="mut">No. ${esc(d.nomor)}</div>` : ''}
  ${d.punya_berkas ? `<div class="mut">${esc(d.file_nama)} (${ukuranBerkas(d.file_ukuran)})</div>` : ''}`;

/** Tautan Buka/Unduh/Ubah/Hapus untuk satu dokumen. */
export function aksiDokumen(d) {
  const links = [];
  if (d.punya_berkas) {
    if (bisaDibuka(d.file_nama)) {
      links.push(`<a href="#" data-buka-dokumen="${d.id}" data-nama="${esc(d.file_nama)}">Buka</a>`);
    }
    links.push(`<a href="${berkasUrl(d.id, true)}">Unduh</a>`);
  }
  if (d.url) links.push(`<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Buka tautan</a>`);
  if (isAdmin()) {
    links.push(
      `<a href="#dok/edit/${d.id}">Ubah</a>`,
      `<a href="#" data-delete-dokumen="${d.id}" data-judul="${esc(d.judul)}">Hapus</a>`,
    );
  }
  return links.join(' · ');
}

export const tanggalDokumen = (d) => tanggalId(d.tanggal);
