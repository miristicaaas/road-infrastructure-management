// Uji formulir DD-1/DD-2 dan pembacaan tabel pintar. Jalankan: node --test tests/js/io.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeZip } from '../../public/js/core/xlsx/zip.js';
import { readTableXlsx, inspectWorkbook } from '../../public/js/core/xlsx/table.js';
import { buildSheetXlsxEntries } from '../../public/js/core/xlsx/sheet.js';
import { buildDd1Entries, buildDd2Entries } from '../../public/js/features/io/io.forms.js';
import { detectDatasets } from '../../public/js/features/io/io.detect.js';
import { readAuto, rowLabel } from '../../public/js/features/io/io.read.js';
import { IO_SCHEMA } from '../../public/js/features/io/io.schema.js';

const RUAS = [
  { id: 11, nama: 'JL. DIPONEGORO', kecamatan: 'Contoh Kota', akses: 'N', panjang: 0.64, lebar: 14, perkerasan: [0.64, 0, 0, 0, 0], kondisi: [0.6400000000000001, 0, 0, 0], lhr: '', keterangan: '' },
  { id: 12, nama: 'JL. MERDEKA', kecamatan: 'Contoh Kota', akses: 'N', panjang: 1.5, lebar: 7, perkerasan: [1, 0, 0.5, 0, 0], kondisi: [0.75, 0.45, 0.3, 0], lhr: '', keterangan: '' },
  { id: 355, nama: 'JL. KENANGA BARU', kecamatan: 'Contoh Utara', akses: 'P', panjang: 2, lebar: 4, perkerasan: [0, 0, 1, 0, 1], kondisi: [1, 0, 0, 1], lhr: '', keterangan: '' },
];
const JEMBATAN = [
  { no: '99.99.011.001', nama: 'Jembatan Contoh 1', ruas_id: 11, nama_ruas: 'JL. DIPONEGORO', kecamatan: 'Contoh Kota', panjang: 6.5, lebar: 10.3, bentang: 1, tipe: ['G', 'A', 'T', 'TA'], kondisi: [0, 2, 3, 4] },
  { no: '99.99.355.001', nama: 'Jembatan Kenanga Baru', ruas_id: 355, nama_ruas: 'JL. KENANGA BARU', kecamatan: 'Contoh Utara', panjang: 12, lebar: 7, bentang: 3, tipe: ['P', 'B', 'L', 'K'], kondisi: [0, 0, 0, 0] },
];
const META = { tahun: 2025, kota: 'KOTA CONTOH' };

const asFile = (bytes, name) => {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  return { name, size: data.length, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.length), text: async () => new TextDecoder().decode(data) };
};
const xlsx = async (entries, name = 'uji.xlsx') => {
  const zip = writeZip(entries);
  return asFile(zip instanceof Blob ? new Uint8Array(await zip.arrayBuffer()) : zip, name);
};
const table = (rows, merges = []) => xlsx(buildSheetXlsxEntries({
  name: 'Sheet1',
  widths: rows[0].map(() => 12),
  rows: rows.map((cells) => ({ cells: cells.map((value) => ({ value })) })),
  merges,
}));
const read = (file, key, options = {}) => readTableXlsx(file, IO_SCHEMA[key], { fallbackFields: { tahun: '2025' }, ...options });
const near = (actual, expected, label) => assert.ok(Math.abs(Number(actual) - expected) < 1e-9, `${label}: ${actual} seharusnya ${expected}`);
const komponen = (row, grup) => ['atas', 'bawah', 'fondasi', 'lantai'].map((k) => row[`${grup}_${k}`]);
const assertRuas = (rows) => {
  assert.deepEqual(rows.map((r) => Number(r.id)), RUAS.map((r) => r.id));
  rows.forEach((row, i) => {
    near(row.panjang, RUAS[i].panjang, 'panjang');
    ['baik', 'sedang', 'rusak_ringan', 'rusak_berat'].forEach((field, j) => near(row[field] || 0, Number(RUAS[i].kondisi[j].toFixed(3)), field));
  });
};

test('ekspor DD-1 memakai lembar formulir dan terbaca kembali tanpa selisih', async () => {
  const file = await xlsx(buildDd1Entries(RUAS, META));
  const result = await read(file, 'ruas');
  assert.equal(result.sheetName, 'Referensi');
  assert.equal(result.dataRowStart, 9);
  assertRuas(result.rows);
  assert.deepEqual(result.rows.map((r) => r.kecamatan), RUAS.map((r) => r.kecamatan));
});

test('ekspor DD-2 menulis kondisi sebagai teks dan terbaca kembali', async () => {
  const file = await xlsx(buildDd2Entries(JEMBATAN, META));
  const result = await read(file, 'jembatan');
  assert.equal(result.sheetName, 'ReferensiJbt');
  assert.deepEqual(result.rows.map((r) => r.no), JEMBATAN.map((r) => r.no));
  assert.deepEqual(komponen(result.rows[0], 'kondisi'), ['Baik', 'Sedang', 'Rusak Ringan', 'Rusak Berat']);
  assert.deepEqual(komponen(result.rows[0], 'tipe'), ['Gelagar', 'A', 'Tiang Pancang', 'Beton Bertulang']);
});

test('jenis tabel dikenali dari isi berkas', async () => {
  const keys = async (file) => detectDatasets(await inspectWorkbook(file)).map((d) => d.key);
  assert.deepEqual(await keys(await xlsx(buildDd1Entries(RUAS, META))), ['ruas']);
  assert.deepEqual(await keys(await xlsx(buildDd2Entries(JEMBATAN, META))), ['jembatan']);
});

const HEAD = ['No Ruas', 'Nama Jalan', 'Kecamatan', 'Panjang (m)', 'Lebar (m)', 'Aspal (m)', 'Lapen (m)', 'Beton (m)', 'Telford (m)', 'Tanah (m)', 'Baik (m)', 'Sedang (m)', 'Rusak Ringan (m)', 'Rusak Berat (m)'];
const m = (v) => Math.round(v * 1e6) / 1e3;

test('panjang dalam meter diubah ke km', async () => {
  const file = await table([HEAD, ...RUAS.map((r) => [r.id, r.nama, r.kecamatan, m(r.panjang), r.lebar, ...r.perkerasan.map(m), ...r.kondisi.map(m)])]);
  assertRuas((await read(file, 'ruas')).rows);
});

test('kondisi dalam persen dihitung dari panjang ruas', async () => {
  const head = HEAD.map((h, i) => (i >= 10 ? h.replace('(m)', '(%)') : i === 4 ? h : h.replace('(m)', '(km)')));
  const file = await table([head, ...RUAS.map((r) => [r.id, r.nama, r.kecamatan, r.panjang, r.lebar, ...r.perkerasan, ...r.kondisi.map((v) => (v / r.panjang) * 100)])]);
  assertRuas((await read(file, 'ruas')).rows);
});

test('tabel berkelompok kecamatan: judul kelompok, nomor kolom, dan subtotal bukan data', async () => {
  const head = HEAD.filter((h) => h !== 'Kecamatan').map((h) => (h.startsWith('Lebar') ? h : h.replace('(m)', '(km)')));
  const blank = (text) => [text, ...Array(head.length - 1).fill('')];
  const row = (r) => [r.id, r.nama, r.panjang, r.lebar, ...r.perkerasan, ...r.kondisi];
  const file = await table([
    head, head.map((_, i) => i + 1),
    blank('KECAMATAN CONTOH KOTA'), row(RUAS[0]), row(RUAS[1]), ['', 'Jumlah', 2.14, ...Array(head.length - 3).fill('')],
    blank('KECAMATAN CONTOH UTARA'), row(RUAS[2]), ['', 'TOTAL', 4.14, ...Array(head.length - 3).fill('')],
  ]);
  const { rows } = await read(file, 'ruas');
  assertRuas(rows);
  assert.deepEqual(rows.map((r) => r.kecamatan), RUAS.map((r) => r.kecamatan));
});

test('tanpa kolom nomor, ruas dikenali dari nama dan ejaan tersimpan dipertahankan', async () => {
  const rows = [HEAD.slice(1), ...RUAS.map((r) => [r.nama.replace('JL.', 'Jalan'), r.kecamatan, m(r.panjang), r.lebar, ...r.perkerasan.map(m), ...r.kondisi.map(m)])];
  const result = await read(await table(rows), 'ruas', { knownItems: RUAS });
  assertRuas(result.rows);
  assert.deepEqual(result.rows.map((r) => r.nama), RUAS.map((r) => r.nama));
});

test('CSV titik koma dengan judul di atas tabel terbaca', async () => {
  const head = HEAD.map((h) => (h.startsWith('Lebar') ? h : h.replace('(m)', '(km)')));
  const lines = [['DATA RUAS'], head, ...RUAS.map((r) => [r.id, r.nama, r.kecamatan, r.panjang, r.lebar, ...r.perkerasan, ...r.kondisi].map((v) => String(v).replace(/^(\d+)\.(\d+)$/, '$1,$2')))];
  const { rows } = await read(asFile(lines.map((l) => l.join(';')).join('\r\n'), 'uji.csv'), 'ruas');
  assert.deepEqual(rows.map((r) => Number(r.id)), [11, 12, 355]);
  assert.equal(rows[1].panjang, '1,5');
});

test('berkas tanpa kolom yang dikenali ditolak', async () => {
  const file = await table([['Tanggal', 'Suhu', 'Cuaca'], ['1', '30', 'Cerah'], ['2', '31', 'Hujan']]);
  await assert.rejects(read(file, 'ruas'));
});

// ---- Perbaikan otomatis tabel yang susunannya salah ----

const KM_HEAD = HEAD.map((h) => (h.startsWith('Lebar') ? h : h.replace('(m)', '(km)')));
const kmRow = (r) => [r.id, r.nama, r.kecamatan, r.panjang, r.lebar, ...r.perkerasan, ...r.kondisi];
const auto = (file, options = {}) => readAuto(file, { key: 'ruas', schema: IO_SCHEMA.ruas, keyField: 'id' }, {
  fallbackFields: { tahun: '2025' }, preferredYear: 2025, knownItems: RUAS, ...options,
});
const assertComplete = ({ rows, warnings }, note) => {
  assertRuas(rows);
  rows.forEach((row, i) => {
    near(row.lebar, RUAS[i].lebar, 'lebar');
    ['hotmix', 'lapen', 'beton', 'telford', 'tanah'].forEach((field, j) => near(row[field] || 0, RUAS[i].perkerasan[j], field));
  });
  assert.deepEqual(rows.map((r) => r.kecamatan), RUAS.map((r) => r.kecamatan));
  if (note) assert.ok(warnings.some(({ message }) => note.test(message)), `catatan ${note} tidak ada`);
};

test('judul kolom yang bergeser dari datanya dibetulkan', async () => {
  assertComplete(await auto(await table([['', ...KM_HEAD], ...RUAS.map((r) => [...kmRow(r), ''])])), /bergeser 1 kolom/);
});

test('tabel tanpa baris judul dikenali dari isinya', async () => {
  assertComplete(await auto(await table(RUAS.map(kmRow))), /tidak punya baris judul/);
});

test('judul panjang dan lebar yang tertukar dibetulkan dari jumlah kondisi', async () => {
  const head = [...KM_HEAD];
  [head[3], head[4]] = [head[4], head[3]];
  assertComplete(await auto(await table([head, ...RUAS.map(kmRow)])), /tertukar/);
});

test('kolom baru diabaikan dan kolom ganda dipilih yang isinya cocok', async () => {
  const head = [...KM_HEAD.slice(0, 4), 'Catatan Internal', 'Panjang (km)', ...KM_HEAD.slice(4)];
  const rows = RUAS.map((r) => { const v = kmRow(r); return [...v.slice(0, 4), 'cek', v[3] + 5, ...v.slice(4)]; });
  assertComplete(await auto(await table([head, ...rows])), /Catatan Internal/);
});

test('satu baris yang isinya bergeser dan baris kembar dibetulkan', async () => {
  const [a, b, c] = RUAS.map(kmRow);
  const file = await table([[...KM_HEAD, ''], [...a, ''], ['', ...b], [...c, ''], [...a, '']]);
  assertComplete(await auto(file), /bergeser dibetulkan/);
});

/** Buku kerja beberapa lembar, dirakit dari berkas satu lembar. */
const workbook = (sheets) => {
  const names = Object.keys(sheets);
  const entries = Object.values(sheets).map((rows) => buildSheetXlsxEntries({
    name: 'X', widths: rows[0].map(() => 12), rows: rows.map((cells) => ({ cells: cells.map((value) => ({ value })) })),
  }));
  const merged = { ...entries[0] };
  entries.forEach((entry, i) => { merged[`xl/worksheets/sheet${i + 1}.xml`] = entry['xl/worksheets/sheet1.xml']; });
  merged['xl/workbook.xml'] = merged['xl/workbook.xml'].replace(/<sheets>.*<\/sheets>/, `<sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 10}"/>`).join('')}</sheets>`);
  merged['xl/_rels/workbook.xml.rels'] = merged['xl/_rels/workbook.xml.rels'].replace('</Relationships>', `${names.map((_, i) => `<Relationship Id="rId${i + 10}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`);
  return xlsx(merged);
};

test('satu lembar per kecamatan digabung menjadi satu impor', async () => {
  const rows = RUAS.map(kmRow);
  const result = await auto(await workbook({ Kota: [KM_HEAD, rows[0], rows[1]], Utara: [KM_HEAD, rows[2]] }));
  assertComplete(result, /2 lembar digabung/);
  assert.deepEqual(result.rows.map((r) => rowLabel(r._row, result)), ['Kota · 2', 'Kota · 3', 'Utara · 2']);
});

test('lembar yang isinya tumpang tindih ditanyakan', async () => {
  const [a, b, c] = RUAS.map(kmRow);
  const file = await workbook({ 'Versi A': [KM_HEAD, a, b], 'Versi B': [KM_HEAD, b, c] });
  await assert.rejects(auto(file), (error) => error.code === 'SHEET_QUESTION' && error.sheets.length === 2);
  assert.deepEqual((await auto(file, { sheetName: 'Versi B' })).rows.map((r) => Number(r.id)), [12, 355]);
});

test('kolom yang benar-benar meragukan ditanyakan, lalu jawabannya dipakai', async () => {
  const head = [...KM_HEAD.slice(0, 4), 'Ukuran X', 'Ukuran Y', ...KM_HEAD.slice(5)];
  const file = await table([head, ...RUAS.map((r) => { const v = kmRow(r); return [...v.slice(0, 4), v[4] + 3, v[4], ...v.slice(5)]; })]);
  let question;
  await assert.rejects(auto(file), (error) => { question = error; return error.code === 'COLUMN_QUESTION'; });
  assert.deepEqual(question.questions.map(({ field, canSkip }) => [field, canSkip]), [['lebar', true]]);
  assert.deepEqual(question.questions[0].options.map(({ title }) => title), ['Ukuran X', 'Ukuran Y']);
  assertComplete(await auto(file, { answers: { [question.sheetName]: { chosen: { lebar: 5 }, keepFields: [] } } }));
  const skipped = await auto(file, { answers: { [question.sheetName]: { chosen: {}, keepFields: ['lebar'] } } });
  assert.ok(!skipped.columns.includes('lebar'));
});

test('baris yang isinya memang salah tidak diubah diam-diam', async () => {
  const rows = RUAS.map(kmRow);
  rows[1][10] = 99;
  const result = await auto(await table([KM_HEAD, ...rows]));
  assert.equal(Number(result.rows[1].baik), 99);
  near(result.rows[1].panjang, 1.5, 'panjang');
});

/** Formulir DD-2 lengkap dinas: ada "NILAI KONDISI" di depan dan kondisi komponen berupa teks. */
const DD2_HEAD = [
  ['No Jembatan', 'Nama Jembatan', 'Dimensi', '', '', 'NILAI KONDISI', 'Bangunan Atas', '', '', 'Bangunan Bawah', '', '', '', '', '', 'Lantai', '', 'No Ruas', 'Kecamatan'],
  ['', '', 'Panjang', 'Lebar', 'Jumlah', '', 'Struktur Bangunan Atas', '', '', 'Pondasi', '', '', 'Kepala Jbt / Pilar', '', '', '', '', '', ''],
  ['', '', '(m)', '(m)', 'Bentang', '', 'Type', 'Bahan', 'Kondisi', 'Type', 'Bahan', 'Kondisi', 'Type', 'Bahan', 'Kondisi', 'Bahan', 'Kondisi', '', ''],
];
const DD2_ROWS = [
  ['99.99.011.001', 'Jembatan Contoh 1', 6.5, 10.3, 1, 3, 'Gelagar', 'Beton', 'Baik', 'Tiang Pancang', 'Beton', 'Sedang', 'Cap', 'Beton', 'Rusak Ringan', 'Beton', 'Baik', 11, 'Contoh Kota'],
  ['99.99.011.002', 'Jembatan Contoh 2', 8.8, 12.3, 2, 1, 'Gelagar', 'Kayu', 'Sedang', 'Tiang Pancang', 'Kayu', 'Baik', 'Cap', 'Kayu', 'Baik', 'Beton', 'Baik', 11, 'Contoh Kota'],
  ['99.99.013.001', 'Jembatan Contoh 3', 17, 9, 3, 0, 'Gelagar', 'Beton', 'Baik', 'Tiang Pancang', 'Beton', 'Baik', 'Cap', 'Beton', 'Baik', 'Beton', 'Baik', 13, 'Contoh Kota'],
];
const DD2_MERGES = ['C1:E1', 'G1:I1', 'J1:O1', 'P1:Q2', 'G2:I2', 'J2:L2', 'M2:O2'];

test('DD-2 lengkap: "NILAI KONDISI" tidak dikira kondisi pilar', async () => {
  const { rows } = await read(await table([...DD2_HEAD, ...DD2_ROWS], DD2_MERGES), 'jembatan');
  assert.deepEqual(rows.map((row) => komponen(row, 'kondisi')), [
    ['Baik', 'Rusak Ringan', 'Sedang', 'Baik'], ['Sedang', 'Baik', 'Baik', 'Baik'], ['Baik', 'Baik', 'Baik', 'Baik'],
  ]);
});

test('kolom kondisi berisi teks ikut ditawarkan saat letaknya ditanyakan', async () => {
  const head = DD2_HEAD.map((row) => [...row]);
  head[1][12] = 'Bagian X';
  head[2][14] = 'Hasil Survei';
  await assert.rejects(read(await table([...head, ...DD2_ROWS], DD2_MERGES), 'jembatan'), (error) => {
    const bawah = error.questions?.find(({ field }) => field === 'kondisi_bawah');
    assert.ok(bawah?.options.some(({ column }) => column === 14), JSON.stringify(error.questions ?? error.message));
    return true;
  });
});
