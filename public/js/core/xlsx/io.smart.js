/**
 * Fungsi murni (tanpa DOM) untuk membaca tabel yang susunannya berbeda-beda:
 * mengenali kolom dari isinya, membuang baris yang bukan data, membaca kecamatan dari
 * baris judul kelompok, serta menyamakan satuan (m/km/%) dengan satuan aplikasi.
 */
import { cariKecamatan } from '../wilayah.js';
import { headerTokens, isPercentHeader } from './io.normalize.js';

const cellText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const nonEmptyCells = (values) => values.map(cellText).filter(Boolean);
const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
};

/** Mengurai angka bergaya Indonesia maupun Inggris; null bila bukan angka. */
export function parseLocaleNumber(raw) {
  let text = cellText(raw).replace(/\s*(?:km|meter|m|cm|%)\.?$/i, '');
  if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(text)) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(text)) text = text.replace(/,/g, '');
  else if (/^\d+,\d+$/.test(text)) text = text.replace(',', '.');
  return /^[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : null;
}

/** Baris penomoran kolom di bawah header: 1 | 2 | 3 | 4 ... atau (1) | (2) | (3) ... */
export function isColumnNumberingRow(values) {
  const cells = nonEmptyCells(values);
  if (cells.length < 4) return false;
  let previous = 0;
  for (const cell of cells) {
    const match = cell.match(/^\(?(\d{1,2})[a-z]?\)?(?:\s*=.*)?$/i);
    if (!match) return false;
    const current = Number(match[1]);
    if (current < previous || current > previous + 2) return false;
    previous = current;
  }
  return previous >= 4;
}

/** Baris yang mengulang judul kolom, mis. header yang dicetak ulang di setiap halaman. */
export function isRepeatedHeader(values, matched, levelsPerCol = []) {
  let hits = 0;
  for (const { columnIndex } of matched) {
    const cell = cellText(values[columnIndex]).toLowerCase();
    if (cell && !/\d/.test(cell) && levelsPerCol[columnIndex]?.some((level) => level.toLowerCase() === cell)) hits++;
  }
  return hits >= 3;
}

/**
 * Baris tanpa kunci dan tanpa satu pun angka wajib (judul kelompok, catatan, blok tanda tangan).
 * Hanya dipakai pada tabel dengan beberapa kolom angka wajib agar baris data yang sekadar
 * kurang lengkap tetap dilaporkan sebagai galat.
 */
export function isNonDataRow(values, matched, schemaFields) {
  const keyCol = schemaFields.find((col) => col.utama);
  const numeric = matched.filter((m) => m.wajib && m.jenis !== 'teks' && m.field !== keyCol?.field);
  if (!keyCol || numeric.length < 2) return false;
  const key = matched.find((m) => m.field === keyCol.field);
  if (key && keyCol.utama.test(cellText(values[key.columnIndex]))) return false;
  return numeric.every((m) => parseLocaleNumber(values[m.columnIndex]) === null);
}

/** Membaca nama kecamatan pada baris judul kelompok, mis. "B. KECAMATAN CONTOH TIMUR". */
export function groupKecamatan(values) {
  const cells = nonEmptyCells(values);
  if (!cells.length || cells.length > 3) return null;
  return cariKecamatan(cells.join(' '));
}

/**
 * Memeriksa kecocokan kolom terhadap isinya (bidang dengan `pola`):
 * - kolom yang belum ditemukan dicari dari isi selnya
 * - kolom yang judulnya cocok tetapi isinya bukan data yang dimaksud ditukar atau dilepas
 */
export function refineColumnsByValues(matched, schemaFields, headers, sampleRows) {
  const result = [...matched];
  const warnings = [];
  const colCount = Math.max(headers.length, 0, ...sampleRows.map((r) => r.values.length));
  const fit = (pattern, col) => {
    const cells = nonEmptyCells(sampleRows.map((r) => r.values[col]));
    return cells.length ? cells.filter((cell) => pattern.test(cell)).length / cells.length : null;
  };

  for (const col of schemaFields.filter((c) => c.pola)) {
    const index = result.findIndex((m) => m.field === col.field);
    const current = index >= 0 ? result[index] : null;
    const currentFit = current ? fit(col.pola, current.columnIndex) : null;
    if (current && (currentFit === null || currentFit >= 0.5)) continue;

    const used = new Set(result.filter((m) => m !== current).map((m) => m.columnIndex));
    let best = null;
    for (let c = 0; c < colCount; c++) {
      if (used.has(c) || c === current?.columnIndex) continue;
      const score = fit(col.pola, c);
      const filled = nonEmptyCells(sampleRows.map((r) => r.values[c])).length;
      if (score >= 0.8 && filled * 2 >= sampleRows.length && (!best || score > best.score)) best = { c, score };
    }

    if (best) {
      const sourceHeader = cellText(headers[best.c]) || `Kolom ${best.c + 1}`;
      const entry = { field: col.field, label: col.label, wajib: col.wajib, jenis: col.jenis, sourceHeader, columnIndex: best.c, fuzzy: true, distance: 0, rank: 1, inferred: true };
      if (current) result[index] = entry;
      else result.push(entry);
      warnings.push({ type: 'value_inferred', field: col.field, label: col.label, sourceHeader, columnIndex: best.c, message: `${cellText(headers[best.c]) ? `Kolom "${sourceHeader}"` : `Kolom ke-${best.c + 1} (tanpa judul)`} dikenali sebagai "${col.label}" dari isinya.` });
    } else if (current && (current.rank ?? 2) < 2) {
      result.splice(index, 1);
      warnings.push({ type: 'value_mismatch', field: col.field, label: col.label, sourceHeader: current.sourceHeader, columnIndex: current.columnIndex, message: `Kolom "${current.sourceHeader}" tidak dibaca sebagai "${col.label}" karena isinya berbeda.` });
    }
  }
  return { matched: result, warnings };
}

/** Satuan yang tertulis pada judul kolom, dibaca dari tingkat header paling bawah. */
export function headerUnit(levels = []) {
  for (const level of [...levels].reverse()) {
    if (isPercentHeader(level)) return '%';
    const tokens = headerTokens(level);
    if (tokens.includes('km') || tokens.includes('kilometer')) return 'km';
    if (tokens.includes('cm')) return 'cm';
    if (tokens.includes('m') || tokens.includes('meter')) return 'm';
  }
  return null;
}

const PER_METER = { km: 1000, m: 1, cm: 0.01 };
const cleanNumber = (value) => String(Number(value.toFixed(6)));

/** Ambang median panjang ruas (km) yang mustahil untuk jalan kota: berarti isinya meter. */
const MAX_PLAUSIBLE_ROAD_KM = 50;

/**
 * Menyamakan satuan nilai `rows` dengan satuan simpan skema. Nilai yang tidak dapat diurai
 * dibiarkan apa adanya agar dilaporkan oleh validator server.
 */
export function harmonizeUnits(rows, matched, schemaFields, levelsPerCol = []) {
  const warnings = [];
  const byField = new Map(schemaFields.map((col) => [col.field, col]));
  const scale = (fields, factor) => {
    for (const row of rows) {
      for (const field of fields) {
        const value = parseLocaleNumber(row[field]);
        if (value !== null) row[field] = cleanNumber(value * factor);
      }
    }
  };
  const units = new Map(matched.map((m) => [m.field, m.ignoreUnit ? null : headerUnit(levelsPerCol[m.columnIndex])]));

  const converted = new Map();
  for (const { field } of matched) {
    const target = byField.get(field)?.satuan;
    const unit = units.get(field);
    if (!target || !PER_METER[unit] || unit === target) continue;
    scale([field], PER_METER[unit] / PER_METER[target]);
    const key = `${unit}>${target}`;
    converted.set(key, [...(converted.get(key) ?? []), byField.get(field).label.replace(/\s*\([^)]*\)$/, '')]);
  }
  for (const [key, labels] of converted) {
    const [from, to] = key.split('>');
    warnings.push({ type: 'unit_converted', field: 'panjang', message: `Satuan ${labels.join(', ')} dikonversi dari ${from} ke ${to}.` });
  }

  const groups = new Map();
  for (const m of matched) {
    const grup = byField.get(m.field)?.grup;
    if (grup) groups.set(grup, [...(groups.get(grup) ?? []), m]);
  }
  const panjangKm = schemaFields.some((col) => col.field === 'panjang' && col.satuan === 'km') && matched.some((m) => m.field === 'panjang');
  if (!panjangKm) return warnings;

  const lengths = rows.map((row) => parseLocaleNumber(row.panjang)).filter((v) => v > 0);
  if (median(lengths) >= MAX_PLAUSIBLE_ROAD_KM) {
    scale(['panjang'], 0.001);
    warnings.push({ type: 'unit_converted', field: 'panjang', message: 'Panjang ruas terbaca dalam meter dan dikonversi ke km.' });
  }

  for (const [grup, members] of groups) {
    const fields = members.map((m) => m.field);
    const sums = rows
      .map((row) => ({ sum: fields.reduce((total, field) => total + (parseLocaleNumber(row[field]) ?? 0), 0), length: parseLocaleNumber(row.panjang) }))
      .filter(({ sum, length }) => sum > 0 && length > 0);
    const ratio = median(sums.map(({ sum, length }) => sum / length));
    const allPercent = sums.length > 0 && sums.filter(({ sum }) => Math.abs(sum - 100) <= 1).length >= sums.length * 0.8;
    const labelledPercent = members.every((m) => units.get(m.field) === '%');

    if (labelledPercent || (allPercent && !(ratio > 0.5 && ratio < 2))) {
      for (const row of rows) {
        const length = parseLocaleNumber(row.panjang);
        const percents = fields.map((field) => parseLocaleNumber(row[field]) ?? 0);
        const total = percents.reduce((a, b) => a + b, 0);
        if (!(length > 0) || !(total > 0)) continue;
        // Kolom Excel berformat persen menyimpan 0,75 untuk 75%.
        const base = total <= 1.01 ? 1 : 100;
        const km = percents.map((p) => Number(((p / base) * length).toFixed(3)));
        if (Math.abs(total - base) <= base * 0.01) {
          const largest = km.indexOf(Math.max(...km));
          km[largest] += length - km.reduce((a, b) => a + b, 0);
        }
        fields.forEach((field, i) => { row[field] = cleanNumber(km[i]); });
      }
      warnings.push({ type: 'percent_converted', field: grup, message: `Nilai ${grup} dalam persen dihitung menjadi km berdasarkan panjang ruas.` });
    } else if (ratio > 100) {
      scale(fields, 0.001);
      warnings.push({ type: 'unit_converted', field: grup, message: `Nilai ${grup} terbaca dalam meter dan dikonversi ke km.` });
    }
  }
  return warnings;
}

/** Kunci pencarian nama ruas/jembatan: tanpa awalan "Jl./Jalan/Jembatan", tanda baca, dan spasi. */
export const nameKey = (name) => headerTokens(name)
  .filter((token, i) => !(i === 0 && ['jalan', 'jembatan'].includes(token)))
  .join('');

/** Peta nama -> nomor dari data yang sudah ada; nama kembar tidak dipakai karena ambigu. */
export function buildNameIndex(items, keyField, nameField = 'nama') {
  const index = new Map();
  for (const item of items) {
    const key = nameKey(item[nameField]);
    if (key) index.set(key, index.has(key) ? null : { id: String(item[keyField]), nama: item[nameField] });
  }
  return index;
}
