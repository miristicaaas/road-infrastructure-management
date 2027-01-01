import { request } from '../../core/http.js';
import { notify } from '../../core/ui.js';
import { riwayatReportUrl } from './riwayat.api.js';

const SIGNATORY_KEY = 'si_jalan_pemeliharaan_signatory';

/** Data pengesahan terakhir, dipakai ulang agar cetak per kegiatan cukup satu klik. */
export function loadSignatory() {
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(SIGNATORY_KEY) || 'null');
  } catch {
    // Data rusak atau penyimpanan lokal dinonaktifkan: anggap kosong.
  }
  return {
    tanggal: String(parsed?.tanggal ?? ''),
    jabatan: String(parsed?.jabatan ?? ''),
    namaPejabat: String(parsed?.namaPejabat ?? ''),
    nip: String(parsed?.nip ?? ''),
  };
}

export function saveSignatory(sign) {
  try {
    localStorage.setItem(SIGNATORY_KEY, JSON.stringify(sign));
  } catch {
    // Abaikan jika penyimpanan lokal dinonaktifkan peramban.
  }
}

export function openReportTab(url, { format, jumlah }) {
  request('POST', '/audit/ekspor', { entitas: 'riwayat', format, jumlah }).catch(() => {});
  // Tanpa 'noopener': dengan opsi itu window.open selalu mengembalikan null sehingga
  // pop-up yang berhasil terbuka pun dikira diblokir.
  if (!window.open(url, '_blank')) {
    notify('Pop-up diblokir browser. Membuka halaman laporan PDF di tab ini...', 'info', { duration: 4000 });
    window.location.href = url;
  }
}

/** Membuka laporan satu kegiatan dan langsung menampilkan dialog cetak / simpan PDF. */
export function printKegiatan(id) {
  openReportTab(riwayatReportUrl({ id, ...loadSignatory(), autoprint: true }), { format: 'pdf', jumlah: 1 });
}

/** Tombol [data-print-kegiatan] di tabel mana pun langsung mencetak kegiatan terkait. */
document.addEventListener('click', (event) => {
  const button = event.target?.closest?.('[data-print-kegiatan]');
  if (button) printKegiatan(button.dataset.printKegiatan);
});
