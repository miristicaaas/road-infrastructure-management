import {
  KODE_KONDISI_JEMBATAN,
  KODE_KONDISI_JEMBATAN_CLASS,
  KONDISI,
  KONDISI_CLASS,
  PERKERASAN,
} from './constants.js';
import { esc } from './dom.js';

export const fmt = (n, digits = 3) => (+n).toLocaleString('id-ID', { maximumFractionDigits: digits });
export const percent = (value, total) => (total ? fmt((value / total) * 100, 1) + '%' : '0%');
export const pill = (text, cssClass) => `<span class="pill ${esc(cssClass)}">${esc(text)}</span>`;
export const kondisiPill = (index) => pill(KONDISI[index], KONDISI_CLASS[index]);
export const kondisiJembatanPill = (code) => pill(
  `${KODE_KONDISI_JEMBATAN[code] ?? 'Tidak diketahui'} (${code})`,
  KODE_KONDISI_JEMBATAN_CLASS[code] ?? 'x',
);
export const statusPill = (status) => {
  if (status === 'Rusak Berat/Runtuh') return kondisiJembatanPill(4);
  if (status === 'Runtuh') return kondisiJembatanPill(5);
  return kondisiPill(Math.max(0, KONDISI.indexOf(status)));
};

/** Indeks kondisi dominan (nilai terbesar; bila seri, yang terakhir; semua 0 -> Baik). */
export const dominantKondisi = (values) => {
  const max = Math.max(...values);
  return max > 0 ? values.lastIndexOf(max) : 0;
};

/** Jenis perkerasan dengan panjang terbesar. */
export const dominantPerkerasan = (values) => PERKERASAN[values.indexOf(Math.max(...values))];

export const rupiah = (value) => (+value ? 'Rp ' + (+value).toLocaleString('id-ID') : '—');

export const ukuranBerkas = (bytes) => (bytes > 1048576
  ? (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB'
  : Math.max(1, Math.ceil(bytes / 1024)) + ' KB');
/** "2026-03-05" -> "05/03/2026" */
export const tanggalId = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
