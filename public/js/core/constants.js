export { KECAMATAN } from './wilayah.js';
export const KONDISI = ['Baik', 'Sedang', 'Rusak Ringan', 'Rusak Berat'];
export const KONDISI_CLASS = ['b', 's', 'r', 'x'];
export const PERKERASAN = ['Hotmix', 'Lapen / Makadam', 'Perkerasan beton', 'Telford / kerikil', 'Tanah'];

/** Menu hanya berisi halaman yang sudah dimigrasi. */
export const MENU = [
  ['dashboard', 'Dashboard'],
  ['ruas', 'Ruas Jalan'],
  ['jbt', 'Jembatan'],
  ['io', 'Ekspor / Impor'],
  ['riw', 'Kegiatan'],
  ['dok', 'Dokumen'],
  ['peta', 'Peta'],
  ['trotoar', 'Trotoar'],
  ['tahun', 'Kelola Tahun'],
];

/** Menu khusus Super Admin (API tetap memeriksa hak akses di server). */
export const ADMIN_MENU = [
  ['pengguna', 'Pengguna'],
  ['audit', 'Log Aktivitas'],
  ['pengaturan', 'Pengaturan Instansi'],
];

/** Menu akun pribadi untuk semua pengguna login. */
export const ACCOUNT_MENU = [
  ['akun', 'Akun Saya'],
];

export const TOLERANSI_KM = 0.002;
export const AKSES = ['N', 'P', 'K'];
export const KOMPONEN = ['Bangunan atas', 'Bangunan bawah', 'Fondasi', 'Lantai'];
/** Arti kode kondisi komponen jembatan. */
export const KODE_KONDISI_JEMBATAN = ['Baik', 'Sedang', 'Sedang', 'Rusak Ringan', 'Rusak Berat/Runtuh', 'Runtuh'];
export const KODE_KONDISI_JEMBATAN_CLASS = ['b', 's', 's', 'r', 'x', 'x'];

export const KONDISI_WARNA = ['#2e7d52', '#c49a26', '#d0752b', '#b3362f'];

/** Label pilihan kondisi sebelum/sesudah kegiatan, per jenis objek. */
export const LABEL_KONDISI_RIWAYAT = { ruas: KONDISI, jbt: KODE_KONDISI_JEMBATAN, trotoar: KONDISI };
