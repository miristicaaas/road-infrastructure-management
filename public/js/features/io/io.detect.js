import { detectHeaderRow, normalizeSchema } from '../../core/xlsx/io.normalize.js';
import { repairColumns } from '../../core/xlsx/io.repair.js';
import { isColumnNumberingRow, refineColumnsByValues } from '../../core/xlsx/io.smart.js';
import { IO_SCHEMA } from './io.schema.js';

/** Urutan impor: ruas lebih dahulu karena jembatan merujuk nomor ruas. */
export const DATASET_ORDER = ['ruas', 'jembatan', 'trotoar'];

const MIN_SCORE = 5;

function scoreSheet(rows, key) {
  const schema = normalizeSchema(IO_SCHEMA[key]);
  const detection = detectHeaderRow(rows, schema) ?? { dataStartIndex: 0, matched: [], headers: [] };
  const sampleRows = rows.slice(detection.dataStartIndex)
    .filter(({ values }) => values.some((v) => String(v ?? '').trim()) && !isColumnNumberingRow(values))
    .slice(0, 60);
  const refined = refineColumnsByValues(detection.matched, schema, detection.headers, sampleRows);
  const { matched } = repairColumns(refined.matched, schema, detection.headers, sampleRows.map((r) => r.values));
  const fields = new Set(matched.map((m) => m.field));
  const keyField = schema.find((col) => col.utama).field;
  const missing = schema.filter((col) => col.wajib && !fields.has(col.field)).length;
  if (key === 'trotoar' && missing) return -1;
  return matched.length + (fields.has(keyField) ? 3 : 0) - missing;
}

/**
 * Mengenali isi tiap lembar kerja (Ruas Jalan, Jembatan, atau Trotoar) dari judul dan isi kolomnya.
 * @param {{ name: string, rows: { values: any[] }[] }[]} workbookSheets hasil inspectWorkbook()
 * @returns {{ key: string, sheetName: string }[]}
 */
export function detectDatasets(workbookSheets) {
  const found = [];
  for (const { name, rows } of workbookSheets) {
    const best = DATASET_ORDER
      .map((key) => ({ key, score: scoreSheet(rows, key) }))
      .reduce((a, b) => (b.score > a.score ? b : a));
    if (best.score >= MIN_SCORE) found.push({ key: best.key, sheetName: name });
  }
  return found;
}
