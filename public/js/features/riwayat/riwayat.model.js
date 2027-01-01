import { KONDISI, LABEL_KONDISI_RIWAYAT } from '../../core/constants.js';

/** "Rusak Ringan → Baik", atau "—" bila kondisi sebelum dan sesudah tidak diisi. */
export function kondisiRiwayat(x) {
  const labels = LABEL_KONDISI_RIWAYAT[x.objek] ?? KONDISI;
  if (x.kondisi_sebelum === null && x.kondisi_sesudah === null) return '—';
  if (x.kondisi_sebelum === null) return `→ ${labels[x.kondisi_sesudah] ?? x.kondisi_sesudah}`;
  return (labels[x.kondisi_sebelum] ?? x.kondisi_sebelum)
    + (x.kondisi_sesudah === null ? '' : ` → ${labels[x.kondisi_sesudah] ?? x.kondisi_sesudah}`);
}

export const detailHash = (x) => (x.objek === 'trotoar'
  ? `trotoar/${String(x.ref).replace(':', '/')}`
  : `${x.objek}/${x.tahun}/${x.ref}`);

export const LABEL_KATEGORI_FOTO = { sebelum: 'Sebelum', sesudah: 'Sesudah', lampiran: 'Lampiran' };

export const fotoKategori = (x, kategori) => x.foto.filter((f) => f.kategori === kategori);

/** Lencana jumlah foto; kuning bila kegiatan sebelum–sesudah belum punya salah satunya. */
export function fotoBadge(x) {
  if (!x.foto.length) return '<span class="riw-foto-badge none">Belum</span>';
  const kurang = x.mode_foto === 'lampiran'
    ? []
    : ['sebelum', 'sesudah'].filter((k) => !fotoKategori(x, k).length);
  return `<span class="riw-foto-badge ${kurang.length ? 'half' : 'full'}">${x.foto.length} foto</span>`
    + (kurang.length ? `<div class="mut">tanpa ${kurang.join(' &amp; ')}</div>` : '');
}
