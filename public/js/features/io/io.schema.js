/**
 * Definisi tunggal skema kolom Excel/CSV untuk ekspor, template, impor, dan pengujian.
 *
 * Setiap kolom memuat:
 *   - field : nama properti internal yang dikirim/diterima API
 *   - label : judul kolom di berkas Excel ekspor & template
 *   - alias : daftar variasi judul kolom (ternormalisasi: huruf kecil & alfanumerik)
 *   - wajib : true bila kolom wajib ada pada berkas impor (bagian 13.2)
 *   - jenis : 'teks' | 'bulat' | 'desimal'
 *
 * Petunjuk tambahan untuk impor pintar (opsional):
 *   - utama  : pola isi kolom kunci; bidang kunci tidak boleh hilang dan menandai baris data yang sah
 *   - kunci  : frasa kata kunci untuk judul bebas; semua kata dalam satu frasa harus ada pada judul
 *   - tolak  : kata yang membatalkan kecocokan kata kunci
 *   - pola   : pola isi sel yang khas, dipakai mengenali kolom tanpa judul yang jelas
 *   - satuan : satuan simpan ('km' | 'm'); kolom bersatuan lain dikonversi otomatis
 *   - grup   : kelompok yang jumlahnya harus sama dengan panjang ruas ('perkerasan' | 'kondisi')
 */

import { POLA_KECAMATAN, POLA_KODE_JEMBATAN, POLA_KODE_RUAS } from '../../core/wilayah.js';

const BUKAN_BADAN_JALAN = ['bahu', 'trotoar', 'drainase', 'saluran', 'rumija', 'damija', 'rumaja', 'damaja', 'median'];
const BUKAN_PANJANG_RUAS = [
  ...BUKAN_BADAN_JALAN, 'kondisi', 'baik', 'sedang', 'rusak', 'mantap', 'perkerasan', 'permukaan', 'hotmix', 'aspal',
  'beton', 'lapen', 'makadam', 'telford', 'kerikil', 'tanah', 'tembus', 'jembatan',
];

export const IO_SCHEMA = {
  ruas: [
    { field: 'tahun', label: 'Tahun', alias: ['tahun', 'tahuninventaris', 'thn'], wajib: false, jenis: 'bulat' },
    { field: 'id', label: 'No. Ruas', alias: ['noruas', 'idruas', 'koderuas', 'id', 'nomorruas', 'nomerruas'], wajib: true, jenis: 'bulat', utama: POLA_KODE_RUAS, kunci: ['no ruas', 'kode ruas', 'id ruas', 'no jalan', 'kode jalan'] },
    { field: 'nama', label: 'Nama Ruas', alias: ['namaruas', 'nama', 'namajalan', 'namaruasjalan', 'ruasjalan'], wajib: true, jenis: 'teks', kunci: ['nama ruas', 'nama jalan', 'ruas jalan'], tolak: ['no', 'kode', 'id', 'panjang', 'lebar', 'status', 'tipe', 'fungsi', 'kelas'] },
    { field: 'kecamatan', label: 'Kecamatan', alias: ['kecamatan', 'kec', 'kecamatanyangdilalui', 'wilayahkecamatan'], wajib: false, jenis: 'teks', kunci: ['kecamatan'], pola: POLA_KECAMATAN },
    { field: 'akses', label: 'Kode Akses', alias: ['kodeakses', 'akses', 'akseskejln', 'aksesk', 'akseskenpk', 'statusjalan'], wajib: false, jenis: 'teks', kunci: ['akses'], pola: /^[NPK]$/i },
    { field: 'panjang', label: 'Panjang (km)', alias: ['panjangkm', 'panjang', 'panjangruas', 'dimensipanjang', 'panjangjalan', 'panjangtotal'], wajib: true, jenis: 'desimal', satuan: 'km', kunci: ['panjang'], tolak: BUKAN_PANJANG_RUAS },
    { field: 'lebar', label: 'Lebar (m)', alias: ['lebarm', 'lebar', 'lebarruas', 'dimensilebar', 'lebarjalan', 'lebarperkerasan'], wajib: true, jenis: 'desimal', satuan: 'm', kunci: ['lebar'], tolak: BUKAN_BADAN_JALAN },
    { field: 'hotmix', label: 'Hotmix (km)', alias: ['hotmixkm', 'hotmix', 'aspalhotmix', 'perkerasanhotmix', 'tipeperkerasanhotmix', 'jenisperkerasanhotmix', 'aspal', 'acwc'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'perkerasan', kunci: ['hotmix', 'hot mix', 'aspal', 'laston'], tolak: ['lapen', 'penetrasi', 'makadam'] },
    { field: 'lapen', label: 'Lapen / Makadam (km)', alias: ['lapenmakadamkm', 'lapenmakadam', 'lapen', 'perkerasanlapen', 'tipeperkerasanlapen', 'makadam', 'penetrasi'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'perkerasan', kunci: ['lapen', 'makadam', 'penetrasi'] },
    { field: 'beton', label: 'Perkerasan Beton (km)', alias: ['perkerasanbetonkm', 'perkerasanbeton', 'beton', 'rigid', 'rigidpavement', 'betonsemen', 'tipeperkerasanbeton'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'perkerasan', kunci: ['beton', 'rigid'], tolak: ['aspal'] },
    { field: 'telford', label: 'Telford / Kerikil (km)', alias: ['telfordkerikilkm', 'telfordkerikil', 'telford', 'kerikil', 'batu', 'agregat', 'sirtu', 'jalanbatu', 'tipeperkerasantelford'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'perkerasan', kunci: ['telford', 'kerikil', 'sirtu', 'agregat', 'batu'] },
    { field: 'tanah', label: 'Tanah (km)', alias: ['tanahkm', 'tanah', 'perkerasantanah', 'jalantanah', 'belumtembus', 'tanahbelumtembus', 'tanahasli', 'tipeperkerasantanah'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'perkerasan', kunci: ['tanah', 'belum tembus'] },
    { field: 'baik', label: 'Baik (km)', alias: ['baikkm', 'baik', 'kondisibaik', 'panjangtiapkondisibaik', 'panjangtiapkondisibaikkm', 'kondisijalanbaik'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'kondisi', kunci: ['baik'] },
    { field: 'sedang', label: 'Sedang (km)', alias: ['sedangkm', 'sedang', 'kondisisedang', 'panjangtiapkondisisedang', 'panjangtiapkondisisedangkm', 'kondisijalansedang'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'kondisi', kunci: ['sedang'] },
    { field: 'rusak_ringan', label: 'Rusak Ringan (km)', alias: ['rusakringankm', 'rusakringan', 'kondisirusakringan', 'panjangtiapkondisirusakringan', 'panjangtiapkondisirusakringankm', 'kondisijalanrusakringan'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'kondisi', kunci: ['rusak ringan', 'rr'] },
    { field: 'rusak_berat', label: 'Rusak Berat (km)', alias: ['rusakberatkm', 'rusakberat', 'kondisirusakberat', 'panjangtiapkondisirusakberat', 'panjangtiapkondisirusakberatkm', 'kondisijalanrusakberat'], wajib: false, jenis: 'desimal', satuan: 'km', grup: 'kondisi', kunci: ['rusak berat', 'rb'] },
    { field: 'lhr', label: 'LHR', alias: ['lhr', 'lalulintasharian', 'lhrt', 'lalulintasharianratarata'], wajib: false, jenis: 'teks', kunci: ['lhr', 'lalu lintas'] },
    { field: 'keterangan', label: 'Keterangan', alias: ['keterangan', 'ket'], wajib: false, jenis: 'teks', kunci: ['keterangan', 'catatan'] },
    { field: 'maps_url', label: 'Tautan Peta', alias: ['tautanpeta', 'mapsurl', 'linkmaps'], wajib: false, jenis: 'teks' },
    { field: 'lat', label: 'Lintang', alias: ['lintang', 'lat', 'latitude'], wajib: false, jenis: 'desimal' },
    { field: 'lng', label: 'Bujur', alias: ['bujur', 'lng', 'lon', 'longitude'], wajib: false, jenis: 'desimal' },
  ],

  jembatan: [
    { field: 'tahun', label: 'Tahun', alias: ['tahun', 'tahuninventaris', 'thn'], wajib: false, jenis: 'bulat' },
    { field: 'no', label: 'No. Jembatan', alias: ['nojembatan', 'kodejembatan', 'no', 'nomorjembatan', 'nojembatanbaru'], wajib: true, jenis: 'teks', utama: POLA_KODE_JEMBATAN, pola: POLA_KODE_JEMBATAN, kunci: ['no jembatan', 'kode jembatan', 'id jembatan'] },
    { field: 'nama', label: 'Nama Jembatan', alias: ['namajembatan', 'nama'], wajib: true, jenis: 'teks', kunci: ['nama jembatan'], tolak: ['no', 'kode', 'id'] },
    { field: 'ruas_id', label: 'ID Ruas', alias: ['idruas', 'ruasid', 'noruas'], wajib: false, jenis: 'bulat', kunci: ['no ruas', 'kode ruas', 'id ruas'] },
    { field: 'kecamatan', label: 'Kecamatan', alias: ['kecamatan', 'kec', 'ket', 'keterangan', 'kecamatanlokasi'], wajib: false, jenis: 'teks', kunci: ['kecamatan'], pola: POLA_KECAMATAN },
    { field: 'panjang', label: 'Panjang (m)', alias: ['panjangm', 'panjang', 'dimensipanjang'], wajib: true, jenis: 'desimal', satuan: 'm', kunci: ['panjang'], tolak: ['ruas', 'jalan', 'kondisi', 'trotoar'] },
    { field: 'lebar', label: 'Lebar (m)', alias: ['lebarm', 'lebar', 'dimensilebar'], wajib: true, jenis: 'desimal', satuan: 'm', kunci: ['lebar'], tolak: ['ruas', 'jalan', 'trotoar', 'jalur'] },
    { field: 'bentang', label: 'Jumlah Bentang', alias: ['jumlahbentang', 'bentang', 'jmlbentang', 'dimensijmlbentang', 'dimensijumlahbentang'], wajib: true, jenis: 'bulat', kunci: ['bentang'], tolak: ['panjang', 'tipe'] },
    { field: 'tipe_atas', label: 'Tipe Bangunan Atas', alias: ['tipebangunanatas', 'bangunanatastipe', 'bangunanatastype', 'atastipe', 'strukturbangunanatastype'], wajib: true, jenis: 'teks', kunci: ['tipe atas', 'bahan atas'], tolak: ['kondisi', 'nilai'] },
    { field: 'tipe_bawah', label: 'Tipe Bangunan Bawah', alias: ['tipebangunanbawah', 'bangunanbawahtipe', 'bangunanbawahtype', 'bawahtipe', 'kepalajbtpilartype', 'kepalajbtpilartipe'], wajib: true, jenis: 'teks', kunci: ['tipe bawah', 'bahan bawah'], tolak: ['kondisi', 'nilai'] },
    { field: 'tipe_fondasi', label: 'Tipe Fondasi', alias: ['tipefondasi', 'fondasitipe', 'fondasitype', 'pondasitype', 'pondasitipe'], wajib: true, jenis: 'teks', kunci: ['tipe fondasi', 'bahan fondasi'], tolak: ['kondisi', 'nilai'] },
    { field: 'tipe_lantai', label: 'Tipe Lantai', alias: ['tipelantai', 'lantaitipe', 'lantaitype', 'lantaibahan'], wajib: true, jenis: 'teks', kunci: ['tipe lantai', 'bahan lantai'], tolak: ['kondisi', 'nilai'] },
    { field: 'kondisi_atas', label: 'Kondisi Bangunan Atas (0-5)', alias: ['kondisibangunanatas05', 'kondisibangunanatas04', 'kondisibangunanatas', 'bangunanataskondisi', 'ataskondisi', 'strukturbangunanataskondisi'], wajib: true, jenis: 'bulat', kunci: ['kondisi atas', 'nilai atas'] },
    { field: 'kondisi_bawah', label: 'Kondisi Bangunan Bawah (0-5)', alias: ['kondisibangunanbawah05', 'kondisibangunanbawah04', 'kondisibangunanbawah', 'bangunanbawahkondisi', 'bawahkondisi', 'kepalajbtpilarkondisi', 'pilarkondisi'], wajib: true, jenis: 'bulat', kunci: ['kondisi bawah', 'nilai bawah'] },
    { field: 'kondisi_fondasi', label: 'Kondisi Fondasi (0-5)', alias: ['kondisifondasi05', 'kondisifondasi04', 'kondisifondasi', 'fondasikondisi', 'pondasikondisi'], wajib: true, jenis: 'bulat', kunci: ['kondisi fondasi', 'nilai fondasi'] },
    { field: 'kondisi_lantai', label: 'Kondisi Lantai (0-5)', alias: ['kondisilantai05', 'kondisilantai04', 'kondisilantai', 'lantaikondisi'], wajib: true, jenis: 'bulat', kunci: ['kondisi lantai', 'nilai lantai'] },
    { field: 'tipe_struktur', label: 'Tipe Struktur', alias: ['tipestruktur', 'tipstruktur', 'tipejembatan'], wajib: false, jenis: 'teks', kunci: ['tipe struktur', 'tipe jembatan'], tolak: ['atas', 'bawah', 'fondasi', 'lantai'] },
    { field: 'sta', label: 'STA', alias: ['sta'], wajib: false, jenis: 'teks' },
    { field: 'maps_url', label: 'Tautan Peta', alias: ['tautanpeta', 'mapsurl'], wajib: false, jenis: 'teks' },
    { field: 'lat', label: 'Lintang', alias: ['lintang', 'lat', 'latitude'], wajib: false, jenis: 'desimal' },
    { field: 'lng', label: 'Bujur', alias: ['bujur', 'lng', 'lon', 'longitude'], wajib: false, jenis: 'desimal' },
  ],

  trotoar: [
    { field: 'tahun', label: 'Tahun', alias: ['tahun', 'tahunanggaran', 'thn'], wajib: false, jenis: 'bulat' },
    { field: 'no', label: 'Nomor', alias: ['nomor', 'no', 'nourut'], wajib: true, jenis: 'bulat', utama: /^\d+$/ },
    { field: 'jalan', label: 'Jalan', alias: ['jalan', 'namajalan', 'ruasjalan', 'namaruas'], wajib: false, jenis: 'teks' },
    { field: 'kecamatan', label: 'Kecamatan', alias: ['kecamatan', 'kec'], wajib: false, jenis: 'teks' },
    { field: 'kegiatan', label: 'Kegiatan', alias: ['kegiatan', 'namakegiatan', 'paketpekerjaan', 'uraiankegiatan'], wajib: true, jenis: 'teks' },
    { field: 'panjang', label: 'Panjang (m)', alias: ['panjangm', 'panjang', 'panjangtrotoar'], wajib: false, jenis: 'desimal' },
    { field: 'lebar', label: 'Lebar', alias: ['lebar', 'lebarm', 'lebarcm', 'lebartrotoar'], wajib: false, jenis: 'teks' },
    { field: 'kondisi', label: 'Kondisi', alias: ['kondisi', 'statuskondisi', 'kondisitrotoar'], wajib: false, jenis: 'teks' },
  ],

  riwayat: [
    { field: 'id', label: 'ID Kegiatan', alias: ['idkegiatan', 'idpemeliharaan', 'id', 'idriwayat'], wajib: false, jenis: 'bulat' },
    { field: 'objek', label: 'Objek (ruas/jbt/trotoar)', alias: ['objek', 'objekruasjbt', 'objekruasjbttrotoar'], wajib: true, jenis: 'teks' },
    { field: 'ref', label: 'Referensi (ID ruas/no jembatan/tahun:nomor trotoar)', alias: ['referensi', 'ref', 'referensiidruasnojembatan', 'idruasnojembatan', 'referensiidruasnojembatantahunnomortrotoar'], wajib: true, jenis: 'teks' },
    { field: 'tahun', label: 'Tahun', alias: ['tahun', 'tahunanggaran'], wajib: true, jenis: 'bulat' },
    { field: 'jenis', label: 'Jenis Kegiatan', alias: ['jeniskegiatan', 'jenispemeliharaan', 'jenis', 'jenispenanganan'], wajib: true, jenis: 'teks' },
    { field: 'panjang', label: 'Panjang (km)', alias: ['panjang', 'panjangkm'], wajib: false, jenis: 'desimal' },
    { field: 'lokasi', label: 'Lokasi', alias: ['lokasi', 'lokasisegmen'], wajib: false, jenis: 'teks' },
    { field: 'uraian', label: 'Uraian', alias: ['uraian', 'uraianpekerjaan'], wajib: false, jenis: 'teks' },
    { field: 'sumber_dana', label: 'Sumber Dana', alias: ['sumberdana'], wajib: false, jenis: 'teks' },
    { field: 'nilai', label: 'Nilai (Rp)', alias: ['nilai', 'nilairp'], wajib: false, jenis: 'bulat' },
    { field: 'kontraktor', label: 'Kontraktor', alias: ['kontraktor', 'pelaksana'], wajib: false, jenis: 'teks' },
    { field: 'kondisi_sebelum', label: 'Kondisi Sebelum (kode)', alias: ['kondisisebelum', 'kondisisebelumkode'], wajib: false, jenis: 'bulat' },
    { field: 'kondisi_sesudah', label: 'Kondisi Sesudah (kode)', alias: ['kondisisesudah', 'kondisisesudahkode'], wajib: false, jenis: 'bulat' },
  ],
};

export const schemaColumns = (fields) => fields.map(({ field, label }) => [field, label]);
export const schemaAliases = (fields) => Object.fromEntries(fields.map(({ field, alias }) => [field, alias]));

export const RUAS_SCHEMA = schemaAliases(IO_SCHEMA.ruas);
export const JEMBATAN_SCHEMA = schemaAliases(IO_SCHEMA.jembatan);
export const TROTOAR_COLUMNS = schemaColumns(IO_SCHEMA.trotoar);
export const TROTOAR_SCHEMA = schemaAliases(IO_SCHEMA.trotoar);
export const RIWAYAT_COLUMNS = schemaColumns(IO_SCHEMA.riwayat);
export const RIWAYAT_SCHEMA = schemaAliases(IO_SCHEMA.riwayat);
