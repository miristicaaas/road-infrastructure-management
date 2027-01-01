import { detectMetadataYear, detectHeaderRow, selectBestSheet } from '../../core/xlsx/io.normalize.js';
import { inspectWorkbook, readTableXlsx } from '../../core/xlsx/table.js';
import { detectDatasets } from './io.detect.js';

/** Nomor baris lembar ke-n digeser sebesar ini agar tetap unik saat beberapa lembar digabung. */
const SHEET_ROW_OFFSET = 100000;
const NOT_FINAL_SHEET = /\b(?:perubahan|diff|selisih|revisi|draft|lama|contoh|petunjuk)\b/i;

/** Tahun yang disebut pada nama lembar atau baris keterangan di atas tabel. */
function sheetYears({ name, rows }, schema) {
  const years = [...name.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
  const metadata = detectMetadataYear(rows, detectHeaderRow(rows, schema)?.rowIndex ?? 0);
  return new Set(metadata ? [...years, metadata] : years);
}

/**
 * Menentukan lembar mana saja yang dibaca:
 * - lembar yang menyebut Tahun Tujuan didahulukan
 * - beberapa lembar dengan nomor yang tidak saling tumpang tindih (mis. satu lembar per kecamatan) digabung
 * - bila isinya tumpang tindih dan tidak ada petunjuk tahun, melempar galat berkode `SHEET_QUESTION`
 */
async function readSheets(source, section, sheets, options) {
  const { schema, keyField } = section;
  const { preferredYear } = options;
  const read = (name) => readTableXlsx(source, schema, { ...options, sheetName: name });
  if (sheets.length < 2) return [await read(sheets[0]?.name)];

  const withYears = sheets.map(({ name, rows }) => ({ sheet: { name, rows }, years: sheetYears({ name, rows }, schema) }));
  const bestOf = (list) => selectBestSheet(list.map(({ sheet }) => sheet), schema, undefined, preferredYear).sheet.name;
  let candidates = preferredYear ? withYears.filter(({ years }) => years.has(preferredYear)) : [];
  const yearMatched = candidates.length > 0;
  if (!yearMatched) candidates = withYears;
  const final = candidates.filter(({ sheet }) => !NOT_FINAL_SHEET.test(sheet.name));
  if (final.length) candidates = final;
  const names = candidates.map(({ sheet }) => sheet.name);
  if (names.length === 1) return [await read(names[0])];
  if (yearMatched && !keyField) return [await read(bestOf(candidates))];

  const parsed = [];
  for (const name of names) parsed.push(await read(name));
  const keys = parsed.map(({ rows }) => new Set(rows.map((row) => String(row[keyField ?? 'no']))));
  const all = new Set(keys.flatMap((set) => [...set]));
  if (keys.reduce((total, set) => total + set.size, 0) === all.size) return parsed;
  // Satu lembar sudah memuat semuanya (rekap gabungan), sisanya hanya rinciannya.
  const complete = keys.findIndex((set) => set.size === all.size);
  const isUnique = keys.filter((set) => set.size === all.size).length === 1;
  if (complete >= 0 && isUnique) return [parsed[complete]];
  if (yearMatched) return [await read(bestOf(candidates))];

  const err = new Error(`Berkas memuat ${names.length} lembar data yang isinya tumpang tindih.`);
  err.code = 'SHEET_QUESTION';
  err.sheets = parsed.map(({ sheetName, rows }) => ({ name: sheetName, count: rows.length }));
  throw err;
}

/**
 * Membaca berkas sampai siap dipratinjau: memilih atau menggabungkan lembar, lalu membetulkan tabelnya.
 * @param {{ key: string, schema: object[], keyField?: string }} section
 */
export async function readAuto(source, section, options = {}) {
  const sheets = await inspectWorkbook(source);
  const own = new Set(detectDatasets(sheets).filter(({ key }) => key === section.key).map(({ sheetName }) => sheetName));
  const usable = options.sheetName ? sheets.filter(({ name }) => name === options.sheetName) : sheets.filter(({ name }) => own.has(name));
  const parts = usable.length ? await readSheets(source, section, usable, options) : [await readTableXlsx(source, section.schema, options)];
  if (parts.length === 1) return parts[0];

  const [first] = parts;
  const names = parts.map(({ sheetName }) => sheetName);
  const columns = first.columns.filter((field) => parts.every((part) => part.columns.includes(field)));
  const shift = (row, i) => (row === undefined ? row : row + i * SHEET_ROW_OFFSET);
  const isShared = ({ message }) => parts.every(({ warnings }) => warnings.some((w) => w.message === message));
  return {
    ...first,
    sheetName: names.join(', '),
    sheetNames: names,
    columns,
    rows: parts.flatMap(({ rows }, i) => rows.map((row) => ({ ...row, _row: shift(row._row, i) }))),
    warnings: [
      // Catatan yang sama di semua lembar cukup ditulis sekali.
      { type: 'sheets_merged', message: `${parts.length} lembar digabung: ${names.join(', ')}.` },
      ...first.warnings.filter(isShared),
      ...parts.flatMap(({ warnings }, i) => warnings.filter((w) => !isShared(w))
        .map((w) => ({ ...w, row: shift(w.row, i), message: `Lembar ${names[i]}: ${w.message}` }))),
    ],
  };
}

/** Teks nomor baris untuk ditampilkan; menyebut nama lembar bila beberapa lembar digabung. */
export function rowLabel(row, parsed) {
  const number = Number(row);
  if (!parsed?.sheetNames || !Number.isFinite(number)) return String(row ?? '');
  return `${parsed.sheetNames[Math.floor(number / SHEET_ROW_OFFSET)]} · ${number % SHEET_ROW_OFFSET}`;
}
