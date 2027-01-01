import { berawalanKode } from '../wilayah.js';
import {
  COORD_PAIR_ALIASES,
  MAX_HEADER_SCAN_ROWS,
  detectHeaderRow,
  detectMetadataYear,
  formatDuplicateColumnsError,
  formatMissingRequiredError,
  isSilentExtraHeader,
  normalizeColumnName,
  normalizeSchema,
  parseCombinedLatLng,
  selectBestSheet,
} from './io.normalize.js';
import { dropTwinRows, KONDISI_RE, pickDuplicateColumn, repairColumns, repairShiftedRows } from './io.repair.js';
import {
  buildNameIndex,
  groupKecamatan,
  harmonizeUnits,
  isColumnNumberingRow,
  isNonDataRow,
  isRepeatedHeader,
  nameKey,
  refineColumnsByValues,
} from './io.smart.js';
import { readZip, writeZip } from './zip.js';

export const IMPORT_MAX_ROWS = 2000;
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** Membuang karakter kontrol yang tidak valid pada XML 1.0 (tetap menjaga TAB, LF, CR). */
export const stripInvalidXmlChars = (value) => String(value ?? '')
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g, '');

export const escapeXml = (value) => stripInvalidXmlChars(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const unescapeXml = (text) => String(text ?? '')
  .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
  .replace(/&apos;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&gt;/g, '>')
  .replace(/&lt;/g, '<')
  .replace(/&amp;/g, '&');

export const columnName = (index) => {
  let name = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
};

export const columnIndex = (reference) => {
  const letters = reference.match(/^[A-Z]+/i)?.[0].toUpperCase();
  if (!letters) return -1;
  return [...letters].reduce((value, char) => value * 26 + char.charCodeAt(0) - 64, 0) - 1;
};

const normalizedHeader = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

const resolveSheetPath = (target) => (target.startsWith('/')
  ? target.slice(1)
  : (target.startsWith('xl/') ? target : `xl/${target}`).split('/').reduce((parts, part) => {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
    return parts;
  }, []).join('/'));

/* ===== Pengurai XML (DOMParser di peramban, fallback murni tanpa DOM di Node) ===== */

const parseXmlDom = (source) => {
  const document = new DOMParser().parseFromString(source, 'application/xml');
  if (document.querySelector('parsererror')) throw new Error('Berkas Excel berisi XML yang tidak valid.');
  return document;
};

const parseTagAttrs = (attrText) => {
  const attrs = {};
  for (const match of attrText.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs[match[1]] = unescapeXml(match[2] ?? match[3] ?? '');
  }
  return attrs;
};

function parseWorkbookMeta(workbookText, relationsText) {
  if (typeof DOMParser !== 'undefined') {
    const workbook = parseXmlDom(workbookText);
    const relationships = parseXmlDom(relationsText);
    const relElements = [...relationships.getElementsByTagNameNS('*', 'Relationship')];
    const relMap = new Map(relElements.map((el) => [el.getAttribute('Id'), el.getAttribute('Target') ?? '']));
    return [...workbook.getElementsByTagNameNS('*', 'sheet')].map((sheetEl) => {
      const state = sheetEl.getAttribute('state') ?? '';
      const relId = sheetEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
        ?? sheetEl.getAttribute('r:id');
      return {
        name: sheetEl.getAttribute('name') ?? '',
        hidden: state === 'hidden' || state === 'veryHidden',
        target: relMap.get(relId) ?? '',
      };
    });
  }

  const relMap = new Map();
  for (const m of relationsText.matchAll(/<(?:[\w-]+:)?Relationship\b([^>]*?)\/?\s*>/g)) {
    const a = parseTagAttrs(m[1]);
    if (a.Id) relMap.set(a.Id, a.Target ?? '');
  }

  const sheets = [];
  for (const m of workbookText.matchAll(/<(?:[\w-]+:)?sheet\b([^>]*?)\/?\s*>/g)) {
    const a = parseTagAttrs(m[1]);
    const state = a.state ?? '';
    const relId = a['r:id'] ?? a.id ?? '';
    sheets.push({
      name: a.name ?? '',
      hidden: state === 'hidden' || state === 'veryHidden',
      target: relMap.get(relId) ?? '',
    });
  }
  return sheets;
}

function parseSharedStrings(sharedText) {
  if (!sharedText) return [];
  if (typeof DOMParser !== 'undefined') {
    return [...parseXmlDom(sharedText).getElementsByTagNameNS('*', 'si')]
      .map((item) => [...item.getElementsByTagNameNS('*', 't')].map((text) => text.textContent).join(''));
  }
  const shared = [];
  for (const si of sharedText.matchAll(/<(?:[\w-]+:)?si\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?si>/g)) {
    const parts = [...si[1].matchAll(/<(?:[\w-]+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?t>)/g)]
      .map((t) => unescapeXml(t[1] ?? ''));
    shared.push(parts.join(''));
  }
  return shared;
}

function expandMergedHeaders(rows, mergeRefs) {
  if (!mergeRefs.length || !rows.length) return rows;
  const byRowNum = new Map(rows.map((r) => [r.rowNumber, r]));
  const origNonEmptyRows = new Set(
    rows
      .filter((r) => (r.values ?? []).some((v) => String(v ?? '').trim() !== ''))
      .map((r) => r.rowNumber),
  );
  for (const ref of mergeRefs) {
    const m = String(ref).match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i);
    if (!m) continue;
    const c1 = columnIndex(m[1]);
    const r1 = Number(m[2]);
    const c2 = columnIndex(m[3]);
    const r2 = Number(m[4]);
    const isVertical = c1 === c2 && r2 > r1;
    if (r1 > MAX_HEADER_SCAN_ROWS && !isVertical) continue;
    const topRow = byRowNum.get(r1);
    const val = topRow ? String(topRow.values[c1] ?? '').trim() : '';
    if (!val) continue;
    // Sel gabungan tegak pada data (mis. satu kecamatan untuk beberapa ruas) berlaku untuk semua barisnya.
    const maxR = isVertical ? r2 : Math.min(r2, MAX_HEADER_SCAN_ROWS);
    const subRowsToCheck = origNonEmptyRows.has(r2 + 1) ? [r2 + 1, r2 + 2] : [];
    const hasSubHeaders = c2 > c1 && subRowsToCheck.some((subR) => {
      const subRow = byRowNum.get(subR);
      if (!subRow) return false;
      let subCols = 0;
      for (let c = c1; c <= c2; c++) {
        const txt = String(subRow.values[c] ?? '').trim();
        if (txt && !/^\d+(?:[.,]\d+)?$/.test(txt)) subCols++;
      }
      return subCols >= 2;
    });
    const expandAllColsOnFirstRow = c2 > c1 && hasSubHeaders;

    for (let r = r1; r <= maxR; r++) {
      // Jangan salin teks header ke baris kosong murni (mis. baris pembatas 4-baris DD-2 R6:R9)
      // agar baris tersebut tidak terbaca sebagai baris data pertama.
      if (r > r1 && !origNonEmptyRows.has(r)) continue;
      const targetRow = byRowNum.get(r);
      if (!targetRow) continue;
      // Untuk merge 1 kolom atau blok multi-kolom yang tidak memayungi sub-header berbeda,
      // isi hanya kolom paling kiri (c1) agar tidak menciptakan kolom duplikat palsu.
      if (expandAllColsOnFirstRow && r === r1) {
        for (let c = c1; c <= c2; c++) {
          if (!String(targetRow.values[c] ?? '').trim()) {
            targetRow.values[c] = val;
          }
        }
      } else if (c1 === c2 || !expandAllColsOnFirstRow) {
        if (!String(targetRow.values[c1] ?? '').trim()) {
          targetRow.values[c1] = val;
        }
      }
    }
  }
  return rows;
}

function parseSheetRows(sheetText, shared) {
  const mergeRefs = [];
  if (typeof DOMParser !== 'undefined') {
    const sheetXml = parseXmlDom(sheetText);
    for (const mc of sheetXml.getElementsByTagNameNS('*', 'mergeCell')) {
      const ref = mc.getAttribute('ref');
      if (ref) mergeRefs.push(ref);
    }
    const sheetData = sheetXml.getElementsByTagNameNS('*', 'sheetData')[0];
    const rowElements = sheetData ? [...sheetData.getElementsByTagNameNS('*', 'row')] : [];
    const rows = rowElements.map((row, idx) => {
      const values = [];
      for (const cell of row.getElementsByTagNameNS('*', 'c')) {
        const index = columnIndex(cell.getAttribute('r') ?? '');
        if (index < 0) continue;
        const type = cell.getAttribute('t');
        const value = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
        values[index] = type === 's' ? (shared[Number(value)] ?? '')
          : type === 'inlineStr' ? [...cell.getElementsByTagNameNS('*', 't')].map((text) => text.textContent).join('')
            : value;
      }
      return { rowNumber: Number(row.getAttribute('r')) || idx + 1, values };
    });
    return expandMergedHeaders(rows, mergeRefs);
  }

  for (const mm of sheetText.matchAll(/<(?:[\w-]+:)?mergeCell\b([^>]*?)\/?\s*>/g)) {
    const a = parseTagAttrs(mm[1]);
    if (a.ref) mergeRefs.push(a.ref);
  }

  const rows = [];
  let idx = 0;
  for (const rowMatch of sheetText.matchAll(/<(?:[\w-]+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?row>)/g)) {
    idx += 1;
    const rowAttrs = parseTagAttrs(rowMatch[1]);
    const rowBody = rowMatch[2];
    const values = [];
    if (rowBody !== undefined) {
      for (const cellMatch of rowBody.matchAll(/<(?:[\w-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?c>)/g)) {
        const cellAttrs = parseTagAttrs(cellMatch[1]);
        const index = columnIndex(cellAttrs.r ?? '');
        if (index < 0) continue;
        const inner = cellMatch[2];
        if (inner === undefined) {
          values[index] = '';
          continue;
        }
        const type = cellAttrs.t;
        if (type === 'inlineStr') {
          values[index] = [...inner.matchAll(/<(?:[\w-]+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?t>)/g)]
            .map((t) => unescapeXml(t[1] ?? ''))
            .join('');
        } else {
          const vMatch = inner.match(/<(?:[\w-]+:)?v\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?v>/);
          const value = vMatch ? unescapeXml(vMatch[1]) : '';
          values[index] = type === 's' ? (shared[Number(value)] ?? '') : value;
        }
      }
    }
    rows.push({ rowNumber: Number(rowAttrs.r) || idx, values });
  }
  return expandMergedHeaders(rows, mergeRefs);
}

/** Pengurai CSV/TSV (mendukung tab hasil salin-tempel Excel, koma, maupun titik koma). */
export function parseCsvRows(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '');
  // Baris pertama bisa berupa judul tanpa pemisah, jadi pemisah dihitung dari beberapa baris awal.
  const sampleText = clean.split(/\r?\n/, 20).join('\n');
  const tabCount = (sampleText.match(/\t/g) || []).length;
  const commaCount = (sampleText.match(/,/g) || []).length;
  const semiCount = (sampleText.match(/;/g) || []).length;
  const delim = tabCount >= Math.max(commaCount, semiCount) && tabCount > 0
    ? '\t'
    : (semiCount > commaCount ? ';' : ',');

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push({ rowNumber: rows.length + 1, values: row });
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push({ rowNumber: rows.length + 1, values: row });
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push({ rowNumber: rows.length + 1, values: row });
  }
  return rows;
}

async function readWorkbookSheets(file) {
  if (typeof file === 'string') {
    const rows = parseCsvRows(file);
    if (!rows.length) throw new Error('Teks tabel kosong.');
    return [{ name: 'Tempelan', hidden: false, rows }];
  }
  if (file.size > IMPORT_MAX_BYTES) throw new Error('Ukuran berkas maksimal 5 MB.');
  const fileName = String(file.name ?? '').toLowerCase();
  if (fileName.endsWith('.csv') || fileName.endsWith('.tsv') || fileName.endsWith('.txt') || file.type === 'text/csv' || file.type === 'text/tab-separated-values') {
    const text = await file.text();
    const rows = parseCsvRows(text);
    if (!rows.length) throw new Error('Berkas teks tabel kosong.');
    return [{ name: 'CSV', hidden: false, rows }];
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer.slice(0, 4));
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) {
    throw new Error('Format Excel lama (.xls) belum didukung langsung. Buka berkas di Excel lalu pilih Save As -> Excel Workbook (.xlsx) atau CSV (.csv).');
  }

  const readEntry = await readZip(buffer);
  const workbookText = await readEntry('xl/workbook.xml');
  const relationsText = await readEntry('xl/_rels/workbook.xml.rels');
  if (!workbookText || !relationsText) throw new Error('Berkas bukan buku kerja Excel yang didukung.');

  const sheetMetas = parseWorkbookMeta(workbookText, relationsText);
  if (!sheetMetas.length) throw new Error('Buku kerja Excel tidak memiliki lembar kerja.');

  const shared = parseSharedStrings(await readEntry('xl/sharedStrings.xml'));
  const sheets = [];
  for (const meta of sheetMetas) {
    if (!meta.target) continue;
    const sheetText = await readEntry(resolveSheetPath(meta.target));
    if (!sheetText) continue;
    sheets.push({
      name: meta.name,
      hidden: meta.hidden,
      rows: parseSheetRows(sheetText, shared),
    });
  }

  return sheets;
}

/** Pembaca lembar pertama sederhana (dipakai oleh riwayat.xlsx.js sampai bagian D). */
export async function parseXlsxRows(file, maxRows = IMPORT_MAX_ROWS) {
  const sheets = await readWorkbookSheets(file);
  const firstVisible = sheets.find((s) => !s.hidden) ?? sheets[0];
  if (!firstVisible || !firstVisible.rows.length) throw new Error('Lembar kerja Excel kosong.');

  const headers = firstVisible.rows[0].values.map((value) => normalizedHeader(String(value ?? '')));
  const dataRows = [];
  for (const { rowNumber, values } of firstVisible.rows.slice(1)) {
    if (!values.some((value) => String(value ?? '').trim())) continue;
    dataRows.push({ rowNumber, values });
    if (dataRows.length > maxRows) throw new Error(`Maksimal ${maxRows} baris dalam satu kali impor.`);
  }
  return { headers, rows: dataRows };
}

const SUMMARY_LABEL_RE = /^(?:total|jumlah|sub\s*total|grand\s*total|rekap(?:itulasi)?|rata\s*-?\s*rata)\b/i;
const RECAP_HEADER_RE = /^(?:tipe\s+jembatan|nilai\s+kondisi(?:\s+jembatan)?|rekomendasi\s+penanganan(?:\s+jembatan)?|rekapitulasi|nomer\s+ruas|nomor\s+ruas)$/i;
const SECTION_BANNER_RE = /^(?:rekap(?:itulasi)?(?:\s+kegiatan)?|daftar\s+kegiatan|pembangunan\s+trotoar|pemeliharaan\s+trotoar)\b/i;

function detectSectionBannerYear(values) {
  const nonEmpty = values.map((v) => String(v ?? '').trim()).filter(Boolean);
  if (!nonEmpty.length || nonEmpty.length > 2) return null;
  const line = nonEmpty.join(' ');
  if (/\btahun\b/i.test(line)) {
    const m = line.match(/\b(20\d{2}|19\d{2})\b/);
    if (m) {
      const y = Number(m[1]);
      if (y >= 2000 && y <= 2100) return y;
    }
  }
  return null;
}

function isSectionTitleRow(values, matched) {
  const nonEmpty = values.map((v) => String(v ?? '').trim()).filter(Boolean);
  if (!nonEmpty.length || nonEmpty.length > 2) return false;
  const keyField = matched.find((m) => m.field === 'no' || m.field === 'id');
  const keyVal = keyField ? String(values[keyField.columnIndex] ?? '').trim() : '';
  if (/^\d+$/.test(keyVal)) return false;
  const joined = nonEmpty.join(' ');
  if (/\b(?:jl\.?|jln\.?|jalan|kec\.?|kecamatan)\b/i.test(joined)) return false;
  return SECTION_BANNER_RE.test(joined);
}

function isRepeatedHeaderRow(values, matched) {
  if (matched.length < 2) return false;
  let hits = 0;
  for (const m of matched) {
    const cellNorm = normalizeColumnName(values[m.columnIndex]);
    const hdrNorm = normalizeColumnName(m.sourceHeader);
    if (cellNorm && hdrNorm && cellNorm === hdrNorm) hits++;
  }
  return hits >= 2;
}

const listRows = (rows) => `${rows.slice(0, 8).join(', ')}${rows.length > 8 ? ', ...' : ''}`;

function isSummaryRow(values, matched) {
  const keyField = matched.find((m) => m.field === 'no' || m.field === 'id');
  const keyVal = keyField ? String(values[keyField.columnIndex] ?? '').trim() : '';
  if (berawalanKode(keyVal) || /^\d+$/.test(keyVal)) return false;

  const nonEmpty = values.map((v) => String(v ?? '').trim()).filter(Boolean);
  return nonEmpty.slice(0, 2).some((txt) => SUMMARY_LABEL_RE.test(txt));
}

function isSecondaryTableStart(values, matched) {
  const keyField = matched.find((m) => m.field === 'no' || m.field === 'id');
  if (!keyField) return false;
  const keyVal = String(values[keyField.columnIndex] ?? '').trim();
  if (keyVal !== '') return false;

  const nonEmpty = values.map((v) => String(v ?? '').trim()).filter(Boolean);
  if (!nonEmpty.length) return false;
  return nonEmpty.some((txt) => RECAP_HEADER_RE.test(txt));
}

/**
 * Galat kolom wajib yang tidak dapat dipastikan otomatis. `questions` memuat kolom berkas yang mungkin
 * dimaksud beserta contoh isinya agar pengguna cukup menunjuk salah satu.
 */
function columnQuestionError(message, fields, { headers, usedCols, dataRows, sheetName, candidates = null, canSkip = true }) {
  const err = new Error(message);
  err.code = 'COLUMN_QUESTION';
  err.sheetName = sheetName;
  const width = Math.max(headers.length, 0, ...dataRows.slice(0, 20).map((row) => row.values.length));
  err.questions = fields.map((col) => ({
    field: col.field,
    label: col.label,
    canSkip: canSkip && !col.utama,
    options: (candidates ?? Array.from({ length: width }, (_, c) => c).filter((c) => !usedCols.has(c)))
      .map((c) => ({
        column: c,
        title: String(headers[c] ?? '').trim(),
        samples: dataRows.map((row) => String(row.values[c] ?? '').trim()).filter(Boolean).slice(0, 3),
      }))
      .filter(({ title, samples }) => samples.length && (col.utama || !title || !isSilentExtraHeader(title)) && (col.jenis === 'teks' || samples.some((v) => /\d/.test(v) || (col.field.startsWith('kondisi_') && KONDISI_RE.test(v))))),
  }));
  return err;
}

/** Membaca daftar sheet yang terlihat beserta baris mentahnya untuk mengenali jenis tabel tiap lembar. */
export async function inspectWorkbook(file, schema = null) {
  const schemaFields = schema ? normalizeSchema(schema) : null;
  const sheets = (await readWorkbookSheets(file)).filter((s) => !s.hidden);
  return sheets.map((sheet) => ({
    name: sheet.name,
    rows: sheet.rows,
    detection: schemaFields ? detectHeaderRow(sheet.rows, schemaFields, MAX_HEADER_SCAN_ROWS) : null,
  }));
}

/**
 * Membaca berkas Excel (.xlsx), CSV/TSV, atau teks tabel hasil salin-tempel secara toleran:
 * - Memilih lembar kerja terlihat yang paling cocok dengan skema (atau sheetName tertentu).
 * - Mendeteksi baris header tunggal maupun header merged multi-baris pada 30 baris pertama.
 * - Membetulkan sendiri judul kolom yang hilang, tertukar, atau bergeser, kolom ganda, dan baris yang selnya bergeser.
 * - Melewati baris rekap TOTAL/JUMLAH dan berhenti sebelum tabel rekap/sekunder di bagian bawah.
 * - Mengenali kolom dari isinya, membuang baris nomor kolom/judul kelompok/tanda tangan, dan menyamakan
 *   satuan m/km/persen (lihat io.smart.js).
 * - Kolom wajib non-kunci yang memang tidak ada di berkas dilewati (data lama dipertahankan server).
 * - Bila letak kolom wajib tidak dapat dipastikan, melempar galat berkode `COLUMN_QUESTION`; jawabannya dikirim
 *   kembali lewat `answers[nama lembar]` = { chosen: bidang -> indeks kolom, keepFields: bidang yang tidak ada }.
 * - `knownItems` (data tersimpan) dipakai mengenali nomor dari nama dan memastikan letak kolom.
 */
export async function readTableXlsx(
  file,
  schema,
  {
    maxRows = IMPORT_MAX_ROWS,
    fallbackFields = null,
    answers = {},
    knownItems = null,
    sheetName = null,
    preferredYear = null,
    preferMetadataYear = false,
    allowMultiYearBlocks = false,
    stopOnSecondaryTable = true,
  } = {},
) {
  const schemaFields = normalizeSchema(schema);
  const sheets = await readWorkbookSheets(file);
  const visibleSheets = sheets.filter((s) => !s.hidden);
  if (!visibleSheets.length) {
    throw new Error('Buku kerja Excel tidak memiliki lembar kerja yang terlihat.');
  }

  let sheet = sheetName ? visibleSheets.find((s) => s.name === sheetName) ?? null : null;
  let detection = null;
  if (sheet) {
    detection = detectHeaderRow(sheet.rows ?? [], schemaFields, MAX_HEADER_SCAN_ROWS);
  } else {
    const selected = selectBestSheet(visibleSheets, schemaFields, MAX_HEADER_SCAN_ROWS, preferredYear);
    sheet = selected?.sheet ?? visibleSheets[0];
    detection = selected?.detection ?? null;
  }

  const { chosen = null, keepFields = [] } = answers[sheet.name] ?? {};
  const headerless = !detection || detection.matched.length < 3;
  if (!detection) {
    // Tabel tanpa baris judul: kolomnya dikenali dari isi data oleh repairColumns().
    const first = sheet.rows[0]?.rowNumber ?? 1;
    detection = { rowIndex: 0, dataStartIndex: 0, rowSpan: 0, rowNumber: first, headerEndRow: first, headers: [], levelsPerCol: [], matched: [], duplicates: [], unknown: [], warnings: [] };
  }

  let matched = [...detection.matched];
  const warnings = [...detection.warnings];
  let levelsPerCol = detection.levelsPerCol ?? [];
  let headers = detection.headers ?? [];
  const keyField = schemaFields.find((col) => col.utama)?.field ?? null;
  const nameField = schemaFields.some((col) => col.field === 'nama') ? 'nama' : 'kegiatan';
  const nameIndex = keyField && knownItems ? buildNameIndex(knownItems, keyField, nameField) : null;
  const known = keyField && knownItems?.length ? new Map(knownItems.map((item) => [String(item[keyField]), item])) : null;
  const belowHeader = sheet.rows
    .slice(detection.dataStartIndex)
    .filter(({ values }) => values.some((v) => String(v ?? '').trim()) && !isColumnNumberingRow(values));

  // Kolom berjudul sama: pilih yang isinya paling cocok, tanyakan hanya bila keduanya sama kuat tetapi berbeda.
  for (const dup of detection.duplicates) {
    const col = schemaFields.find((c) => c.field === dup.field);
    if (chosen && dup.field in chosen) continue;
    const picked = pickDuplicateColumn(dup, matched, schemaFields, belowHeader.map((r) => r.values), known);
    if (picked === null) {
      throw columnQuestionError(formatDuplicateColumnsError([dup]), [col], { headers, usedCols: new Set(), dataRows: belowHeader, sheetName: sheet.name, candidates: dup.indices });
    }
    matched = matched.map((m) => (m.field === dup.field ? { ...m, columnIndex: picked, sourceHeader: headers[picked] || m.sourceHeader } : m));
    warnings.push({ type: 'duplicate_resolved', field: dup.field, columnIndex: picked, message: `Ada ${dup.indices.length} kolom "${dup.label}" (${dup.headers.map((h) => `"${h}"`).join(', ')}); dipakai kolom "${headers[picked]}" karena isinya paling cocok.` });
  }

  for (const [field, columnIndex] of Object.entries(chosen ?? {})) {
    const col = schemaFields.find((c) => c.field === field);
    matched = matched.filter((m) => m.field !== field && m.columnIndex !== columnIndex);
    matched.push({ field, label: col.label, wajib: col.wajib, jenis: col.jenis, sourceHeader: headers[columnIndex] || `Kolom ${columnIndex + 1}`, columnIndex, fuzzy: false, distance: 0, fixed: true });
  }
  const sampleRows = belowHeader
    .filter(({ values }) => !isNonDataRow(values, matched, schemaFields) && !isSummaryRow(values, matched))
    .slice(0, 60);
  const refined = refineColumnsByValues(matched, schemaFields, headers, sampleRows.length ? sampleRows : belowHeader.slice(0, 60));
  matched = [...refined.matched, ...(detection.percentMatched ?? []).filter((p) => !refined.matched.some((m) => m.field === p.field))];
  warnings.push(...refined.warnings);
  const repaired = repairColumns(matched, schemaFields, headers, belowHeader.map((r) => r.values), known);
  if (repaired.warnings.length) {
    matched = repaired.matched;
    if (repaired.shift) {
      headers = Array.from({ length: headers.length + 2 }, (_, c) => headers[c - repaired.shift] ?? '');
      levelsPerCol = headers.map((_, c) => levelsPerCol[c - repaired.shift] ?? []);
    }
    warnings.push(...repaired.warnings);
  }
  if (matched.length < 2) throw new Error('Isi tabel tidak dikenali. Pastikan berkas memuat tabel data beserta judul kolomnya.');
  if (headerless && repaired.warnings.length) {
    detection.dataStartIndex = 0;
    warnings.push({ type: 'headerless', message: 'Tabel tidak punya baris judul kolom; kolomnya dikenali dari isi data.' });
  }

  const metadataYear = detectMetadataYear(sheet.rows, detection.rowIndex);
  const mappingSpecs = new Map();
  matched.forEach((m) => mappingSpecs.set(m.field, m.columnIndex));

  const matchedFields = new Set(matched.map((m) => m.field));

  // Koordinat gabungan dalam 1 kolom (mis. "Koordinate": "S00.02756 E106.84232")
  let coordPairCol = null;
  if (!matchedFields.has('lat') && !matchedFields.has('lng')
    && schemaFields.some((c) => c.field === 'lat') && schemaFields.some((c) => c.field === 'lng')) {
    const usedCols = new Set(matched.map((m) => m.columnIndex));
    const idx = headers.findIndex((h, cIdx) => {
      if (usedCols.has(cIdx)) return false;
      const norm = normalizeColumnName(h);
      return COORD_PAIR_ALIASES.includes(norm);
    });
    if (idx >= 0) coordPairCol = idx;
  }

  if (coordPairCol !== null) {
    const hdr = String(headers[coordPairCol] ?? `Kolom ${coordPairCol + 1}`).trim();
    matchedFields.add('lat');
    matchedFields.add('lng');
    matched.push(
      { field: 'lat', label: 'Lintang', wajib: false, jenis: 'desimal', sourceHeader: hdr, columnIndex: coordPairCol, fuzzy: false, distance: 0 },
      { field: 'lng', label: 'Bujur', wajib: false, jenis: 'desimal', sourceHeader: hdr, columnIndex: coordPairCol, fuzzy: false, distance: 0 },
    );
    warnings.push({
      type: 'coord_pair_split',
      field: 'lat',
      sourceHeader: hdr,
      columnIndex: coordPairCol,
      message: `Kolom koordinat gabungan "${hdr}" dipecah otomatis menjadi Lintang dan Bujur.`,
    });
  }

  const appliedFallbacks = {};
  const hasExplicitYearCol = matchedFields.has('tahun');
  const resolvedFallbackYear = preferMetadataYear
    ? (metadataYear ?? fallbackFields?.tahun ?? null)
    : (fallbackFields?.tahun ?? metadataYear ?? null);
  if (!hasExplicitYearCol && resolvedFallbackYear !== null && resolvedFallbackYear !== '') {
    appliedFallbacks.tahun = String(resolvedFallbackYear);
    matchedFields.add('tahun');
    const yearMsg = !preferMetadataYear && metadataYear && fallbackFields?.tahun && Number(fallbackFields.tahun) !== Number(metadataYear)
      ? `Judul berkas bertuliskan Tahun ${metadataYear}, namun impor tetap diarahkan ke Tahun Tujuan yang dipilih (${fallbackFields.tahun}).`
      : `Kolom Tahun tidak tercantum di tabel; memakai tahun ${resolvedFallbackYear}.`;
    warnings.push({
      type: 'fallback_year',
      field: 'tahun',
      message: yearMsg,
    });
  }
  const missingRequired = schemaFields.filter((col) => col.wajib && !matchedFields.has(col.field) && !keepFields.includes(col.field));
  const missingKey = missingRequired.some((col) => col.field === keyField);
  const keyFromName = Boolean(missingKey && matchedFields.has(nameField) && (nameIndex?.size || (nameIndex && nameField === 'kegiatan')));
  const missingOthers = missingRequired.filter((col) => col.field !== keyField);
  const dataStartIndex = detection.dataStartIndex;

  // Bila header kunci ("NO RUAS" / "No. Jembatan") di-merge horizontal di atas beberapa kolom tanpa sub-header
  // (mis. K1 nomor urut 1,2,3.. dan K3 nomor ruas asli 11,12,13..), otomatis pilih kolom ID aslinya.
  const preScanRows = sheet.rows.slice(dataStartIndex, dataStartIndex + 20)
    .filter((r) => (r.values ?? []).some((v) => String(v ?? '').trim())
      && !isColumnNumberingRow(r.values) && !isNonDataRow(r.values, matched, schemaFields));
  const keyMatch = matched.find((m) => m.field === 'id' || m.field === 'no');
  if (keyMatch && !keyMatch.fixed && preScanRows.length >= 2) {
    const startCol = keyMatch.columnIndex;
    const hdrs = headers;
    const usedElsewhere = new Set(matched.filter((m) => m !== keyMatch).map((m) => m.columnIndex));
    let spanEnd = startCol;
    while (spanEnd + 1 < hdrs.length && String(hdrs[spanEnd + 1] ?? '').trim() === '' && !usedElsewhere.has(spanEnd + 1)) {
      spanEnd++;
    }
    if (spanEnd > startCol) {
      const sampleCols = (colIdx) => preScanRows.slice(0, 12).map((r) => String(r.values?.[colIdx] ?? '').trim());
      const isSeqNumbers = (vals) => vals.every((v, idx) => v === String(idx + 1));
      const startVals = sampleCols(startCol);
      if (isSeqNumbers(startVals) || startVals.every((v) => v === '')) {
        for (let c = startCol + 1; c <= spanEnd; c++) {
          const candVals = sampleCols(c);
          const nonEmpty = candVals.filter(Boolean);
          if (nonEmpty.length === candVals.length && (!isSeqNumbers(candVals) || startVals.every((v) => v === ''))) {
            keyMatch.columnIndex = c;
            mappingSpecs.set(keyMatch.field, c);
            warnings.push({
              type: 'merged_key_refined',
              field: keyMatch.field,
              columnIndex: c,
              message: `Kolom "${keyMatch.sourceHeader}" membaca isi dari K${c + 1} (contoh: ${candVals[0]}), melewati kolom nomor urut.`,
            });
            break;
          }
        }
      }
    }
  }

  const shifted = repairShiftedRows(sheet.rows.slice(dataStartIndex), matched, schemaFields);
  if (shifted.repaired.length) {
    warnings.push({ type: 'rows_shifted', row: shifted.repaired[0], message: `${shifted.repaired.length} baris yang isinya bergeser dibetulkan otomatis (baris ${listRows(shifted.repaired)}).` });
  }

  const rawDataRows = [];
  let currentSectionYear = resolvedFallbackYear !== null && resolvedFallbackYear !== ''
    ? String(resolvedFallbackYear)
    : null;
  // Tabel per kecamatan sering hanya menyebut kecamatannya di judul tabel atau nama lembar.
  let currentKecamatan = matchedFields.has('kecamatan') ? null
    : [...sheet.rows.slice(0, detection.rowIndex).map((r) => r.values), [sheet.name]].map(groupKecamatan).find(Boolean) ?? null;
  let usedGroupKecamatan = false;
  const hasKecamatanField = schemaFields.some((col) => col.field === 'kecamatan');
  const noteRows = [];
  for (const rowObj of shifted.rows) {
    if (!rowObj.values.some((v) => String(v ?? '').trim())) continue;
    if (isColumnNumberingRow(rowObj.values) || isRepeatedHeader(rowObj.values, matched, levelsPerCol)) continue;
    if (allowMultiYearBlocks) {
      const bannerYear = detectSectionBannerYear(rowObj.values);
      if (bannerYear !== null) {
        currentSectionYear = String(bannerYear);
        warnings.push({
          type: 'section_year_switched',
          row: rowObj.rowNumber,
          field: 'tahun',
          message: `Baris ${rowObj.rowNumber}: terdeteksi blok data Tahun Anggaran ${bannerYear}.`,
        });
        continue;
      }
      if (isSectionTitleRow(rowObj.values, matched) || isRepeatedHeaderRow(rowObj.values, matched)) {
        continue;
      }
    }
    if (stopOnSecondaryTable && rawDataRows.length > 0 && isSecondaryTableStart(rowObj.values, matched)) {
      warnings.push({
        type: 'secondary_table_stopped',
        row: rowObj.rowNumber,
        message: `Pembacaan dihentikan sebelum baris ${rowObj.rowNumber} karena terdeteksi tabel rekap/tabel lain di bagian bawah.`,
      });
      break;
    }
    if (isSummaryRow(rowObj.values, matched)) {
      warnings.push({
        type: 'summary_row_skipped',
        row: rowObj.rowNumber,
        message: `Baris ${rowObj.rowNumber} dilewati karena terdeteksi sebagai baris jumlah/total.`,
      });
      continue;
    }
    if (isNonDataRow(rowObj.values, matched, schemaFields)) {
      const kecamatan = hasKecamatanField ? groupKecamatan(rowObj.values) : null;
      if (kecamatan) currentKecamatan = kecamatan;
      else noteRows.push(rowObj.rowNumber);
      continue;
    }
    if (currentKecamatan) usedGroupKecamatan = true;
    rawDataRows.push({
      ...rowObj,
      ...(allowMultiYearBlocks ? { sectionYear: currentSectionYear } : {}),
      groupKecamatan: currentKecamatan,
    });
  }
  if (noteRows.length) {
    warnings.push({
      type: 'note_rows_skipped',
      row: noteRows[0],
      message: `${noteRows.length} baris tanpa nomor dan ukuran dilewati karena bukan baris data (baris ${listRows(noteRows)}).`,
    });
  }
  if (usedGroupKecamatan && !matchedFields.has('kecamatan')) {
    matchedFields.add('kecamatan');
    warnings.push({ type: 'group_kecamatan', field: 'kecamatan', message: 'Kecamatan dibaca dari judul tabel atau judul kelompoknya.' });
  }

  if (missingRequired.length) {
    const context = { headers, usedCols: new Set(matched.map((m) => m.columnIndex)), dataRows: rawDataRows, sheetName: sheet.name, canSkip: Boolean(keyField) };
    if (missingKey && !keyFromName) {
      throw columnQuestionError(formatMissingRequiredError(missingRequired), missingRequired.filter((col) => col.field === keyField), context);
    }
    const question = columnQuestionError(formatMissingRequiredError(missingOthers), missingOthers, context);
    if (!keyField || question.questions.some(({ options }) => options.length)) throw question;
    missingOthers.forEach((col) => warnings.push({
      type: 'missing_kept',
      field: col.field,
      label: col.label,
      message: `Kolom "${col.label}" tidak ada di berkas; nilai lama yang tersimpan dipertahankan.`,
    }));
  }

  if (rawDataRows.length > maxRows) {
    throw new Error(`Maksimal ${maxRows} baris dalam satu kali impor.`);
  }
  if (!rawDataRows.length) {
    throw new Error('Tidak ada baris data yang dapat diimpor.');
  }

  const presentFields = schemaFields.filter((col) => matchedFields.has(col.field)).map((col) => col.field);
  const usedColumnIndices = new Set([
    ...matched.map((m) => m.columnIndex),
    ...(coordPairCol !== null ? [coordPairCol] : []),
  ]);
  const filteredWarnings = warnings.filter((w) => !(w.type === 'unknown_column' && usedColumnIndices.has(w.columnIndex)));

  let rows = rawDataRows.map(({ rowNumber, values, sectionYear, groupKecamatan: kecamatan }) => {
    const item = { _row: rowNumber };
    for (const [field, columnIndex] of mappingSpecs) item[field] = String(values[columnIndex] ?? '').trim();
    if (!hasExplicitYearCol && sectionYear !== undefined && sectionYear !== null) {
      item.tahun = String(sectionYear);
    }
    if (coordPairCol !== null) {
      const rawCoord = String(values[coordPairCol] ?? '').trim();
      if (!rawCoord) {
        item.lat = '';
        item.lng = '';
      } else {
        const pair = parseCombinedLatLng(rawCoord);
        if (pair) {
          item.lat = String(pair.lat);
          item.lng = String(pair.lng);
        } else {
          item.lat = rawCoord;
          item.lng = '';
        }
      }
    }
    if (kecamatan && !item.kecamatan) item.kecamatan = kecamatan;
    if (keyFromName) {
      const stored = nameIndex.get(nameKey(item[nameField]));
      item[keyField] = stored?.id ?? '';
      // Nama hanya dipakai sebagai kunci di sini; ejaan yang tersimpan ("JL." / "Jalan") tidak ikut diganti.
      if (stored) item[nameField] = stored.nama;
    }
    for (const [f, val] of Object.entries(appliedFallbacks)) {
      if (!(f in item)) {
        item[f] = val;
      }
    }
    return item;
  });

  if (keyFromName) {
    const found = rows.filter((row) => row[keyField]).length;
    if (nameField === 'kegiatan') {
      // Nomor kegiatan trotoar hanya urutan: kegiatan baru mendapat nomor setelah nomor terakhir.
      let next = Math.max(0, ...knownItems.map((item) => Number(item[keyField]) || 0));
      rows.forEach((row) => { if (!row[keyField]) row[keyField] = String(++next); });
    } else if (found * 2 < rows.length) {
      throw columnQuestionError(
        formatMissingRequiredError(schemaFields.filter((col) => col.field === keyField)),
        schemaFields.filter((col) => col.field === keyField),
        { headers, usedCols: new Set(matched.map((m) => m.columnIndex)), dataRows: rawDataRows, sheetName: sheet.name },
      );
    }
    presentFields.push(keyField);
    filteredWarnings.push({ type: 'key_from_name', field: keyField, message: `Kolom nomor tidak ada di berkas; ${found} dari ${rows.length} baris dikenali dari namanya${nameField === 'kegiatan' && found < rows.length ? ', sisanya diberi nomor baru' : ''}.` });
  }
  filteredWarnings.push(...harmonizeUnits(rows, matched, schemaFields, levelsPerCol));
  if (keyField) {
    const twins = dropTwinRows(rows, keyField);
    rows = twins.rows;
    if (twins.dropped.length) {
      filteredWarnings.push({ type: 'twin_rows', row: twins.dropped[0], message: `${twins.dropped.length} baris kembar yang isinya sama persis dilewati (baris ${listRows(twins.dropped)}).` });
    }
  }

  return {
    rows,
    columns: presentFields,
    warnings: filteredWarnings,
    sheetName: sheet.name,
    availableSheets: visibleSheets.map((s) => s.name),
    headerRow: detection.rowNumber,
    headerEndRow: detection.headerEndRow ?? detection.rowNumber,
    dataRowStart: rawDataRows[0].rowNumber,
    dataRowEnd: rawDataRows[rawDataRows.length - 1].rowNumber,
    metadataYear,
    matched,
  };
}

/** Membungkus isi lembar tunggal beserta styles.xml menjadi berkas-berkas OOXML yang lengkap. */
export function packageXlsxEntries(sheetName, stylesXml, worksheetBody, { definedNamesXml = '' } = {}) {
  const safeSheetName = escapeXml(stripInvalidXmlChars(sheetName).slice(0, 31) || 'Data');
  return {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/></sheets>${definedNamesXml}</workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': stylesXml,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${worksheetBody}</worksheet>`,
  };
}

/**
 * Menghasilkan peta berkas XML OOXML (murni tanpa DOM) untuk ekspor Excel:
 * - membuang karakter kontrol yang tidak valid di XML 1.0
 * - menebalkan baris header (s="1" di xl/styles.xml)
 * - mengatur lebar kolom otomatis (<cols>)
 * - membekukan baris header (<sheetViews> ySplit="1")
 */
export function buildTableXlsxEntries(sheetName, headers, items) {
  const rowXml = (values, rowNumber, styleIndex = 0) => {
    const styleAttr = styleIndex ? ` s="${styleIndex}"` : '';
    return `<row r="${rowNumber}">${values.map((value, index) => {
      const address = `${columnName(index)}${rowNumber}`;
      if (value === null || value === undefined || value === '') {
        return styleAttr ? `<c r="${address}"${styleAttr}/>` : `<c r="${address}"/>`;
      }
      if (typeof value === 'number' && Number.isFinite(value)) {
        return `<c r="${address}"${styleAttr}><v>${value}</v></c>`;
      }
      return `<c r="${address}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }).join('')}</row>`;
  };

  const colWidths = headers.map(([key, title]) => {
    let maxLen = stripInvalidXmlChars(title).length;
    for (const item of items) {
      const raw = item?.[key];
      if (raw === null || raw === undefined || raw === '') continue;
      const text = stripInvalidXmlChars(raw);
      const longestLine = text.split(/\r?\n/).reduce((m, line) => Math.max(m, line.length), 0);
      if (longestLine > maxLen) maxLen = longestLine;
    }
    return Math.min(48, Math.max(10, maxLen + 3));
  });

  const colsXml = `<cols>${colWidths.map(
    (width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
  ).join('')}</cols>`;

  const sheetViewsXml = '<sheetViews><sheetView tabSelected="1" workbookViewId="0">'
    + '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
    + '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'
    + '</sheetView></sheetViews>';

  const sheetRows = [
    rowXml(headers.map(([, title]) => title), 1, 1),
    ...items.map((item, index) => rowXml(headers.map(([key]) => item[key]), index + 2, 0)),
  ].join('');

  const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="2">'
    + '<font><sz val="11"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="11"/><color rgb="FF15305A"/><name val="Calibri"/></font>'
    + '</fonts>'
    + '<fills count="3">'
    + '<fill><patternFill patternType="none"/></fill>'
    + '<fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EFF9"/><bgColor indexed="64"/></patternFill></fill>'
    + '</fills>'
    + '<borders count="2">'
    + '<border><left/><right/><top/><bottom/><diagonal/></border>'
    + '<border><left/><right/><top/><bottom style="thin"><color rgb="FFC5D1E3"/></bottom><diagonal/></border>'
    + '</borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="2">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
    + '</cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '</styleSheet>';

  return packageXlsxEntries(
    sheetName,
    stylesXml,
    `${sheetViewsXml}${colsXml}<sheetData>${sheetRows}</sheetData>`,
  );
}

export function buildTableXlsxBlob(sheetName, headers, items) {
  return writeZip(buildTableXlsxEntries(sheetName, headers, items));
}

export function downloadXlsxBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename.replace(/[<>:"/\\|?*]+/g, '-')}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTableXlsx(filename, sheetName, headers, items) {
  downloadXlsxBlob(filename, buildTableXlsxBlob(sheetName, headers, items));
}
