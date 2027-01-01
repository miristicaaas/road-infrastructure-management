/**
 * Susunan berkas ekspor formulir dinas:
 *   - DD-1 (Ruas Jalan)  : lembar "Referensi", header baris 6-8, data mulai baris 9, kolom A-W
 *   - DD-2 (Jembatan)    : lembar "ReferensiJbt", header baris 6-8, data mulai baris 9, kolom A-O
 *
 * Posisi sel, judul kolom, rumus persen, dan gaya sengaja sama dengan formulir yang dipakai dinas
 * sehingga hasil ekspor dapat langsung disandingkan atau diimpor kembali.
 */
import { downloadXlsxBlob } from '../../core/xlsx/table.js';
import { buildSheetXlsxEntries } from '../../core/xlsx/sheet.js';
import { writeZip } from '../../core/xlsx/zip.js';
import { WILAYAH } from '../../core/wilayah.js';

const FONT = { font: 'Arial Narrow', size: 10 };
const ALL_THIN = { left: 'thin', right: 'thin', top: 'thin', bottom: 'thin' };
const HEADER_START_ROW = 6;
const HEADER_END_ROW = 8;
const FIRST_DATA_ROW = 9;
const TEMPLATE_BLANK_ROWS = 25;

const META_LABEL = { ...FONT, bold: true, h: 'left', v: 'center' };
const META_COLON = { ...FONT, h: 'right', v: 'center' };
const HEADER_CELL = { ...FONT, bold: true, h: 'center', v: 'center', wrap: true, border: ALL_THIN };

/** Teks kondisi komponen DD-2 menurut kode 0-5 yang tersimpan. */
export const KONDISI_DD2 = ['Baik', 'Sedang', 'Sedang', 'Rusak Ringan', 'Rusak Berat', 'Runtuh'];

/** Kepanjangan kode tipe per komponen. Kode lain (mis. bangunan bawah A/B) ditulis apa adanya. */
const TIPE_DD2 = [
  { G: 'Gelagar', P: 'Plat' },
  {},
  { T: 'Tiang Pancang', L: 'Langsung' },
  { TA: 'Beton Bertulang', K: 'Kayu' },
];

/** Membuang sisa galat pecahan biner (mis. 0.6400000000000001) tanpa mengubah nilainya. */
const num = (value, digits = 3) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(digits)) : value;
};

const headerRows = (labelRows, width) => labelRows.map(({ height, labels }) => ({
  height,
  cells: Array.from({ length: width }, (_, col) => ({ value: labels[col] ?? '', style: HEADER_CELL })),
}));

/* ===== DD-1 Ruas Jalan ===== */

const DD1_WIDTHS = [5.86, 1.71, 5.29, 48, 25.14, 16.57, 12.14, 12, 17.86, 17.86, 17.86, 17.86, 13.14, 12, 10.86, 10.14, 12, 10.14, 10.86, 10.14, 13.29, 7, 7.71];
const DD1_MERGES = [
  'A6:C8', 'D6:D8', 'E6:E8', 'F6:F8', 'G6:G8', 'H6:L6', 'M6:T6', 'U6:U8', 'V6:V8', 'W6:W8',
  'H7:H8', 'I7:I8', 'J7:J8', 'K7:K8', 'L7:L8', 'M7:N7', 'O7:P7', 'Q7:R7', 'S7:T7',
];
const DD1_HEADER = [
  { labels: { 0: 'NO RUAS', 3: 'NAMA RUAS JALAN', 4: 'KECAMATAN                                YANG DILALUI', 5: 'PANJANG RUAS\n(Km)', 6: 'LEBAR RUAS\n(M)', 7: 'JENIS PERKERASAN (KM)', 12: 'PANJANG TIAP KONDISI ', 20: 'LHR ', 21: 'AKSES KE\nN/P/K', 22: 'KET' } },
  { height: 12.75, labels: { 7: 'HOTMIX', 8: 'Lapen / Makadam', 9: 'Perkerasan Beton', 10: 'Telford/ Kerikil', 11: 'Tanah/ Belum Tembus', 12: 'BAIK', 14: 'SEDANG', 16: 'RUSAK RINGAN', 18: 'RUSAK BERAT' } },
  { labels: { 12: 'KM', 13: '%', 14: 'KM', 15: '%', 16: 'KM', 17: '%', 18: 'KM', 19: '%' } },
];

/** Kolom yang diberi garis tegak kiri-kanan pada baris data DD-1 (kolom di antaranya tanpa garis sendiri). */
const DD1_RULED = new Set([4, 6, 8, 10, 12, 14, 16, 18, 21]);

function dd1Style(col, isFirst, isLast) {
  const border = DD1_RULED.has(col) ? { left: 'thin', right: 'thin' } : {};
  if (col === 0 || col === 20) border.left = 'thin';
  if (col === 22) border.right = 'thin';
  if (col === 21 && !isFirst) Object.assign(border, { top: 'hair', bottom: 'hair' });
  if (isLast) border.bottom = 'thin';
  const h = col === 0 || col >= 20 ? 'center' : (col === 3 || col === 4 ? 'left' : 'right');
  const isKm = col === 5 || (col >= 7 && col <= 19);
  return { ...FONT, h, v: 'center', format: isKm ? '0.000' : undefined, border };
}

function dd1Values(item, index, rowNumber) {
  const panjang = num(item.panjang);
  const cells = [
    index + 1, null, num(item.id), item.nama, item.kecamatan, panjang, num(item.lebar, 2),
    ...item.perkerasan.map((km) => num(km) ?? 0),
  ].map((value) => ({ value }));
  item.kondisi.forEach((km, i) => {
    const value = num(km) ?? 0;
    const kmColumn = 'MOQS'[i];
    cells.push(
      { value },
      panjang > 0 ? { formula: `(${kmColumn}${rowNumber}/F${rowNumber})*100`, value: (value / panjang) * 100 } : { value: null },
    );
  });
  cells.push({ value: item.lhr }, { value: item.akses }, { value: item.keterangan });
  return cells;
}

/** Baris "NO" di kepala DD-1 dan DD-2 sengaja kosong; diisi manual oleh pengguna di Excel. */
export function buildDd1Entries(items, { tahun, kota }) {
  const meta = [['PROVINSI', WILAYAH.provinsi], ['DAERAH', kota], ['NO', ''], ['TAHUN', Number(tahun) || tahun]];
  const rows = [
    ...meta.map(([label, value], i) => ({
      height: i === 1 || i === 2 ? 12.75 : undefined,
      cells: [{ value: label, style: META_LABEL }, null, { value: ':', style: META_COLON }, { value, style: META_LABEL }],
    })),
    { cells: [] },
    ...headerRows(DD1_HEADER, DD1_WIDTHS.length),
  ];
  const total = items.length || TEMPLATE_BLANK_ROWS;
  for (let i = 0; i < total; i++) {
    const values = items.length ? dd1Values(items[i], i, FIRST_DATA_ROW + i) : DD1_WIDTHS.map(() => ({ value: null }));
    rows.push({ cells: values.map((cell, col) => ({ ...cell, style: dd1Style(col, i === 0, i === total - 1) })) });
  }
  return buildSheetXlsxEntries({
    name: 'Referensi',
    widths: DD1_WIDTHS,
    rows,
    merges: DD1_MERGES,
    headerStartRow: HEADER_START_ROW,
    headerEndRow: HEADER_END_ROW,
  });
}

/* ===== DD-2 Jembatan ===== */

/** Kolom Tipe, Kondisi, dan Ket sedikit lebih lebar dari formulir asli agar teksnya tidak terpotong. */
const DD2_WIDTHS = [15.86, 25, 39.57, 7.86, 7.86, 7.86, 9, 11, 13, 11, 12, 11, 13, 11, 17];
const DD2_MERGES = ['A6:A8', 'B6:B8', 'C6:C8', 'D6:F6', 'G6:N6', 'O6:O8', 'G7:H7', 'I7:J7', 'K7:L7', 'M7:N7'];
const DD2_HEADER = [
  { height: 12.75, labels: { 0: 'No. Jembatan', 1: 'Nama\nJembatan', 2: 'Nama Ruas ', 3: 'Dimensi', 6: 'Tipe/ Kondisi', 14: 'Ket' } },
  { height: 25.5, labels: { 3: 'Panjang', 4: 'Lebar ', 5: 'Jml.\nBentang', 6: 'Bangunan Atas', 8: 'Bangunan Bawah', 10: 'Fondasi', 12: 'Lantai' } },
  { height: 12.75, labels: { 3: '(m)', 4: '(m)', 5: '(bh)', 6: 'Tipe ', 7: 'Kondisi', 8: 'Tipe', 9: 'Kondisi', 10: 'Tipe', 11: 'Kondisi', 12: 'Tipe', 13: 'Kondisi' } },
];
const DD2_DATA_CELL = { ...FONT, h: 'center', v: 'center' };

const dd2Values = (item) => [
  item.no, item.nama, item.ruas ?? '', num(item.panjang, 2), num(item.lebar, 2), num(item.bentang, 0),
  ...item.tipe.flatMap((tipe, i) => [
    TIPE_DD2[i]?.[String(tipe ?? '').trim().toUpperCase()] ?? tipe,
    KONDISI_DD2[item.kondisi[i]] ?? item.kondisi[i],
  ]),
  item.kecamatan,
];

export function buildDd2Entries(items, { tahun, kota }) {
  const meta = [['PROVINSI', WILAYAH.provinsi], ['DAERAH', kota], ['NO', ''], ['TAHUN', tahun]];
  const rows = [
    ...meta.map(([label, value]) => ({
      height: 12.75,
      cells: [{ value: label, style: META_LABEL }, { value: `: ${value}`.trim(), style: META_LABEL }],
    })),
    { height: 12.75, cells: [] },
    ...headerRows(DD2_HEADER, DD2_WIDTHS.length),
    ...items.map((item) => ({ cells: dd2Values(item).map((value) => ({ value, style: DD2_DATA_CELL })) })),
  ];
  return buildSheetXlsxEntries({
    name: 'ReferensiJbt',
    widths: DD2_WIDTHS,
    rows,
    merges: DD2_MERGES,
    headerStartRow: HEADER_START_ROW,
    headerEndRow: HEADER_END_ROW,
  });
}

export const downloadDd1 = (filename, items, meta) => downloadXlsxBlob(filename, writeZip(buildDd1Entries(items, meta)));
export const downloadDd2 = (filename, items, meta) => downloadXlsxBlob(filename, writeZip(buildDd2Entries(items, meta)));
