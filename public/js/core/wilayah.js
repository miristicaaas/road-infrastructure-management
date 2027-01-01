/**
 * Wilayah kerja instansi. Nilainya berasal dari .env (WILAYAH_*) dan disematkan server
 * di resources/views/app.blade.php; nilai bawaan dipakai saat pengujian tanpa peramban.
 */
const BAWAAN = {
  provinsi: 'Provinsi Contoh',
  kode: '99.99',
  kecamatan: ['Contoh Kota', 'Contoh Selatan', 'Contoh Utara', 'Contoh Barat', 'Contoh Timur', 'Contoh Tenggara'],
  pusat_peta: [-2.5, 118],
  zoom_peta: 5,
  batas: null,
};

function bacaHalaman() {
  if (typeof document === 'undefined') return {};
  try {
    return JSON.parse(document.getElementById('data-wilayah')?.textContent || '{}');
  } catch {
    return {};
  }
}

export const WILAYAH = { ...BAWAAN, ...bacaHalaman() };
export const KECAMATAN = WILAYAH.kecamatan;

const escRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const polaNama = (nama) => nama.trim().split(/\s+/).map(escRegex).join('\\s+');
const [KODE_PROV, KODE_KAB] = WILAYAH.kode.split('.');

/** Nomor jembatan NN.NN.RRR.SSS dengan pemisah apa pun. */
export const POLA_KODE_JEMBATAN = new RegExp(`^${KODE_PROV}\\D?${KODE_KAB}\\D?(?:\\d{1,3}|JPO)\\D?\\d{1,3}$`, 'i');
export const POLA_KODE_RUAS = new RegExp(`^(?:${escRegex(WILAYAH.kode)}\\.)?\\d+$`);
export const berawalanKode = (text) => String(text).startsWith(`${WILAYAH.kode}.`);

/** Kata terakhir nama kecamatan (mis. "Selatan") bila hanya dimiliki satu kecamatan. */
const AKHIRAN = KECAMATAN
  .map((nama) => ({ nama, akhir: nama.trim().split(/\s+/).pop().toLowerCase(), majemuk: /\s/.test(nama.trim()) }))
  .filter(({ akhir, majemuk }, _, semua) => majemuk && semua.filter((x) => x.akhir === akhir).length === 1);

const SEMUA_NAMA = [...KECAMATAN.map(polaNama), ...AKHIRAN.map(({ akhir }) => escRegex(akhir))];

/** Isi sel yang hanya berupa nama kecamatan. */
export const POLA_KECAMATAN = new RegExp(`^(?:kec(?:amatan)?\\.?\\s*)?(?:${SEMUA_NAMA.join('|') || '(?!)'})$`, 'i');

const AWALAN_KEC = '\\bkec(?:amatan)?\\.?\\s*:?\\s*';
const URUT_PANJANG = [...KECAMATAN].sort((a, b) => b.length - a.length);

/**
 * Mencari nama kecamatan di dalam teks, mis. "B. KECAMATAN CONTOH TIMUR".
 * Nama satu kata wajib diawali "Kec."/"Kecamatan" karena sering sama dengan nama jalan.
 */
export function cariKecamatan(text) {
  for (const nama of URUT_PANJANG) {
    const awalan = /\s/.test(nama.trim()) ? `(?:${AWALAN_KEC}|\\b)` : AWALAN_KEC;
    if (new RegExp(`${awalan}${polaNama(nama)}(?![\\p{L}\\d])`, 'iu').test(text)) return nama;
  }
  return AKHIRAN.find(({ akhir }) => new RegExp(`${AWALAN_KEC}${escRegex(akhir)}(?![\\p{L}\\d])`, 'iu').test(text))?.nama ?? null;
}

/** true bila koordinat berada di dalam WILAYAH_BATAS, atau bila batas tidak diatur. */
export function dalamWilayah(lat, lng) {
  if (!Array.isArray(WILAYAH.batas)) return true;
  const [latMin, lngMin, latMaks, lngMaks] = WILAYAH.batas;
  return lat >= latMin && lat <= latMaks && lng >= lngMin && lng <= lngMaks;
}
