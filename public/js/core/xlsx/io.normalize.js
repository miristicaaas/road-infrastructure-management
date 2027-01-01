/**
 * Fungsi murni (tanpa DOM) untuk normalisasi nama kolom Excel/CSV, pencocokan alias
 * dengan toleransi salah ketik, deteksi header tunggal maupun multi-baris (merged),
 * deteksi tahun metadata di kepala berkas, dan pemilihan lembar kerja.
 */
import { berawalanKode } from '../wilayah.js';

export const MAX_HEADER_SCAN_ROWS = 30;
export const MIN_FUZZY_LENGTH = 6;
export const MAX_FUZZY_DISTANCE = 2;
export const COORD_PAIR_ALIASES = ['koordinate', 'koordinat', 'titikkoordinat', 'latlng', 'koordinatlatlng'];

/**
 * Mengurai satu nilai koordinat baik desimal (-0.02756) maupun berawalan/berakhiran
 * arah mata angin (S00.02756, N00.00216, E106.84232, W106.84232).
 */
export function parseSingleCoord(raw, axis = 'lat') {
  const txt = String(raw ?? '').trim().replace(',', '.');
  if (!txt) return null;
  const max = axis === 'lng' ? 180 : 90;
  const match = txt.match(/^([NSEW])?\s*([+-]?\d+(?:\.\d+)?)\s*([NSEW])?$/i);
  if (!match) return null;
  const dir = (match[1] || match[3] || '').toUpperCase();
  let num = Number(match[2]);
  if (!Number.isFinite(num)) return null;
  if (dir === 'S' || dir === 'W') num = -Math.abs(num);
  else if (dir === 'N' || dir === 'E') num = Math.abs(num);
  if (Math.abs(num) > max) return null;
  return num;
}

/**
 * Mengurai sel koordinat gabungan dalam satu kolom, misalnya:
 * - "S00.02756 E106.84232"
 * - "N00.00216 E106.85674"
 * - "-0.02756, 106.84232"
 * Mengembalikan { lat, lng } (angka desimal) atau null.
 */
export function parseCombinedLatLng(raw) {
  const txt = String(raw ?? '').trim();
  if (!txt) return null;

  // Format berarah mata angin: "S00.02756 E106.84232" atau "0.02756 S, 106.84232 E"
  const dirPairs = [...txt.matchAll(/([NS])\s*([+-]?\d+(?:[.,]\d+)?)|([+-]?\d+(?:[.,]\d+)?)\s*([NS])|([EW])\s*([+-]?\d+(?:[.,]\d+)?)|([+-]?\d+(?:[.,]\d+)?)\s*([EW])/gi)];
  let lat = null;
  let lng = null;
  for (const m of dirPairs) {
    if (m[1] || m[4]) {
      const val = parseSingleCoord(`${m[1] || m[4]}${(m[2] || m[3]).replace(',', '.')}`, 'lat');
      if (val !== null) lat = val;
    } else if (m[5] || m[8]) {
      const val = parseSingleCoord(`${m[5] || m[8]}${(m[6] || m[7]).replace(',', '.')}`, 'lng');
      if (val !== null) lng = val;
    }
  }
  if (lat !== null && lng !== null) {
    return { lat, lng };
  }

  // Format dua angka desimal dipisah koma, titik koma, atau spasi: "-0.02756, 106.84232"
  const plain = txt.match(/^\s*([+-]?\d+(?:[.,]\d+)?)\s*[,;\s/]+\s*([+-]?\d+(?:[.,]\d+)?)\s*$/);
  if (plain) {
    const pLat = parseSingleCoord(plain[1], 'lat');
    const pLng = parseSingleCoord(plain[2], 'lng');
    if (pLat !== null && pLng !== null) {
      return { lat: pLat, lng: pLng };
    }
  }
  return null;
}

const rawNormalize = (text) => String(text ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '');

/**
 * Normalisasi nama kolom Excel:
 * - abaikan huruf besar/kecil dan diakritik
 * - hapus satuan/keterangan dalam tanda kurung, mis. (km), (m), (0-5), (Rp)
 * - hapus awalan "Kolom"
 * - abaikan spasi dan tanda baca
 */
export function normalizeColumnName(text) {
  const cleaned = String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^\s*kolom\b[\s:.\-/]*/i, '');
  return cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Jarak sunting Levenshtein antara dua string. */
export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let curr = new Array(n + 1);

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

/**
 * Menerima format skema array (IO_SCHEMA.*) atau objek lama ({ field: aliases })
 * dan menormalkannya menjadi daftar definisi kolom seragam.
 */
export function normalizeSchema(schema) {
  if (Array.isArray(schema)) {
    return schema.map((col) => ({
      ...col,
      field: col.field,
      label: col.label ?? col.field,
      alias: Array.isArray(col.alias) ? col.alias : [],
      wajib: col.wajib !== false,
      jenis: col.jenis ?? 'teks',
    }));
  }
  return Object.entries(schema ?? {}).map(([field, alias]) => ({
    field,
    label: field,
    alias: Array.isArray(alias) ? alias : [],
    wajib: true,
    jenis: 'teks',
  }));
}

const TOKEN_SYNONYMS = {
  nomor: 'no', nomer: 'no', type: 'tipe', jenis: 'tipe', pondasi: 'fondasi',
  jl: 'jalan', jln: 'jalan', kec: 'kecamatan', abutment: 'bawah', abutmen: 'bawah', pilar: 'bawah',
};
const MAX_KEYWORD_HEADER_TOKENS = 10;

/** Memecah judul kolom menjadi kata-kata baku (sinonim umum disamakan) untuk pencocokan kata kunci. */
export function headerTokens(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((token) => TOKEN_SYNONYMS[token] ?? token);
}

/** Mencocokkan judul kolom bebas lewat kata kunci skema (`kunci`), menghormati kata penolak (`tolak`). */
function matchByKeywords(candidates, cols) {
  for (const cand of candidates) {
    const tokens = new Set(headerTokens(cand));
    if (!tokens.size || tokens.size > MAX_KEYWORD_HEADER_TOKENS) continue;
    let best = null;
    let tie = false;
    for (const col of cols) {
      if (!col.kunci?.length || col.tolak?.some((word) => tokens.has(word))) continue;
      const size = Math.max(0, ...col.kunci
        .map((phrase) => phrase.split(' '))
        .filter((words) => words.every((word) => tokens.has(word)))
        .map((words) => words.length));
      if (!size) continue;
      if (!best || size > best.size) {
        best = { col, size };
        tie = false;
      } else if (size === best.size) {
        tie = true;
      }
    }
    if (best && !tie) return best.col;
  }
  return null;
}

function fieldCandidates(col) {
  const set = new Set();
  const add = (value) => {
    const base = normalizeColumnName(value);
    const raw = rawNormalize(value);
    if (base) set.add(base);
    if (raw) set.add(raw);
  };
  add(col.label);
  for (const a of col.alias) add(a);
  return [...set];
}

/**
 * Judul resmi DD-2 untuk nilai keseluruhan jembatan. Ejaannya hanya berselisih dua huruf dari "Pilar Kondisi",
 * jadi tidak boleh dianggap salah ketik dari kolom kondisi komponen.
 */
const NEVER_FUZZY_HEADERS = new Set(['nilaikondisi', 'nilaikondisijembatan']);

/**
 * Mencocokkan satu teks header kolom (atau beberapa kandidat label dari header multi-baris)
 * ke definisi kolom skema.
 */
export const isPercentHeader = (txt) => /(?:%|\bpersen\b)/i.test(String(txt ?? ''));

export function matchColumnHeader(headerInput, schemaFields) {
  const candidates = Array.isArray(headerInput) ? headerInput : [headerInput];
  const candidateHasPercent = candidates.some(isPercentHeader);
  const entries = schemaFields
    .filter((col) => {
      if (!candidateHasPercent) return true;
      return isPercentHeader(col.label) || (col.alias ?? []).some(isPercentHeader);
    })
    .map((col) => ({
      col,
      terms: fieldCandidates(col),
    }));

  if (!entries.length) return null;

  // 1. Pencocokan tepat pada kandidat paling spesifik terlebih dahulu.
  for (const cand of candidates) {
    const norm = normalizeColumnName(cand);
    const raw = rawNormalize(cand);
    if (!norm && !raw) continue;
    for (const { col, terms } of entries) {
      if ((norm && terms.includes(norm)) || (raw && terms.includes(raw))) {
        const matchedTerm = norm && terms.includes(norm) ? norm : raw;
        const weakGenericNo = matchedTerm === 'no' && normalizeColumnName(col.label) !== 'no';
        const weakFallbackKet = (matchedTerm === 'ket' || matchedTerm === 'keterangan') && col.field !== 'keterangan';
        return { col, fuzzy: false, distance: 0, rank: (weakGenericNo || weakFallbackKet) ? 1 : 2 };
      }
    }
  }

  // 2. Pencocokan toleran salah ketik (hanya jika nama >= 6 huruf dan tidak ambigu).
  for (const cand of candidates) {
    const norm = normalizeColumnName(cand);
    const raw = rawNormalize(cand);
    const target = norm || raw;
    if (!target || target.length < MIN_FUZZY_LENGTH || NEVER_FUZZY_HEADERS.has(target)) continue;

    const fuzzyMatches = [];
    for (const { col, terms } of entries) {
      let minDist = Infinity;
      for (const term of terms) {
        if (term.length < MIN_FUZZY_LENGTH) continue;
        if (Math.abs(term.length - target.length) > MAX_FUZZY_DISTANCE) continue;
        const dist = levenshtein(target, term);
        if (dist < minDist) minDist = dist;
      }
      if (minDist <= MAX_FUZZY_DISTANCE) {
        fuzzyMatches.push({ col, distance: minDist });
      }
    }

    if (fuzzyMatches.length === 1) {
      return { col: fuzzyMatches[0].col, fuzzy: true, distance: fuzzyMatches[0].distance, rank: 2 };
    }
  }

  // 3. Judul bebas (mis. "Panjang Jalan Kondisi Baik") dicocokkan lewat kata kunci, prioritas terendah.
  const keywordCol = matchByKeywords(candidates, entries.map(({ col }) => col));
  return keywordCol ? { col: keywordCol, fuzzy: true, distance: 0, rank: 0 } : null;
}

/** Kolom pelengkap yang lazim ada di formulir dinas; aman diabaikan tanpa peringatan. */
const SILENT_EXTRA_HEADERS = new Set(['no', 'nourut', 'nomor', 'nomorurut', 'namaruas', 'namaruasjalan']);
export const isSilentExtraHeader = (txt) => isPercentHeader(txt) || SILENT_EXTRA_HEADERS.has(normalizeColumnName(txt));

const cleanCellText = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/**
 * Menggabungkan 1 sampai 3 baris header bertingkat (seperti sel merged pada formulir Excel dinas:
 * Dimensi -> Panjang / (m), Tipe/Kondisi -> Bangunan Atas -> Tipe / Kondisi).
 * Mengembalikan { displayHeaders, candidatesPerCol, levelsPerCol }.
 */
export function combineMultiRowHeaders(rowsSlice) {
  const rawGrid = rowsSlice.map((item) => (Array.isArray(item) ? item : (item?.values ?? [])).map(cleanCellText));
  const colCount = Math.max(0, ...rawGrid.map((r) => r.length));
  if (rawGrid.length <= 1) {
    const row0 = Array.from({ length: colCount }, (_, c) => rawGrid[0]?.[c] ?? '');
    return {
      displayHeaders: row0,
      candidatesPerCol: row0.map((txt) => (txt ? [txt] : [])),
      levelsPerCol: row0.map((txt) => (txt ? [txt] : [])),
    };
  }

  // Salin label grup horizontal hanya jika ada sub-header di bawah sel kosong tersebut
  // dan baris di atasnya tidak memulai label induk baru yang berbeda.
  const expanded = rawGrid.map((r) => [...r]);
  for (let r = 0; r < expanded.length - 1; r++) {
    let carry = '';
    for (let c = 0; c < colCount; c++) {
      const val = expanded[r][c] ?? '';
      const currUpper = r > 0 ? (rawGrid[r - 1][c] ?? '') : '';
      const prevUpper = r > 0 ? (rawGrid[r - 1][c - 1] ?? '') : '';
      const startsNewUpper = r > 0 && currUpper !== '' && currUpper !== prevUpper;
      const hasChildBelow = expanded.slice(r + 1).some((below) => (below[c] ?? '') !== '');
      if (val !== '') {
        carry = val;
      } else if (!startsNewUpper && hasChildBelow && carry !== '') {
        expanded[r][c] = carry;
      } else {
        carry = '';
      }
    }
  }

  const displayHeaders = [];
  const candidatesPerCol = [];
  const levelsPerCol = [];

  for (let c = 0; c < colCount; c++) {
    const levels = [];
    levelsPerCol.push(levels);
    for (let r = 0; r < expanded.length; r++) {
      const v = expanded[r][c] ?? '';
      if (v && levels[levels.length - 1] !== v) {
        levels.push(v);
      }
    }
    if (!levels.length) {
      displayHeaders.push('');
      candidatesPerCol.push([]);
      continue;
    }

    const nonUnitLevels = levels.filter((v) => normalizeColumnName(v) !== '');
    const last = levels[levels.length - 1];
    const lastNonUnit = nonUnitLevels[nonUnitLevels.length - 1] ?? last;
    const prevNonUnit = nonUnitLevels.length >= 2 ? nonUnitLevels[nonUnitLevels.length - 2] : '';
    const hasPercentLevel = levels.some(isPercentHeader);

    const candidates = [];
    const pushCand = (s) => {
      if (s && !candidates.includes(s)) candidates.push(s);
    };

    // Urutan prioritas pencocokan untuk kolom bertingkat:
    // 1. Pasangan induk+anak terdekat (mis. "Bangunan Atas Tipe", "Panjang (m)")
    if (prevNonUnit && lastNonUnit !== prevNonUnit) {
      pushCand(`${prevNonUnit} ${last}`);
      if (!hasPercentLevel) pushCand(`${prevNonUnit} ${lastNonUnit}`);
    }
    // 2. Gabungan semua level (mis. "Dimensi Panjang (m)")
    pushCand(levels.join(' '));
    // 3. Label non-unit terbawah beserta satuannya (mis. "Panjang (m)", "No. Jembatan", "Ket")
    if (lastNonUnit) {
      pushCand(last !== lastNonUnit || hasPercentLevel ? `${lastNonUnit} ${last}` : lastNonUnit);
    }

    displayHeaders.push(
      prevNonUnit && nonUnitLevels.length >= 2 && nonUnitLevels[0] === levels[0] && levels.length >= 3
        ? `${prevNonUnit} ${lastNonUnit}${last !== lastNonUnit ? ` ${last}` : ''}`.trim()
        : levels.join(' ').trim(),
    );
    candidatesPerCol.push(candidates);
  }

  return { displayHeaders, candidatesPerCol, levelsPerCol };
}

function looksLikeDataRow(values) {
  const nonEmpty = values.map(cleanCellText).filter(Boolean);
  if (nonEmpty.length < 3) return false;
  let dataSignal = 0;
  for (const v of nonEmpty) {
    if (berawalanKode(v)) return true;
    if (/^[+-]?\d+(?:[.,]\d+)?$/.test(v) && !/^\((m|km|bh)\)$/i.test(v)) dataSignal++;
  }
  return dataSignal >= 3;
}

/**
 * Memetakan satu baris (atau header gabungan multi-baris) ke skema kolom.
 */
export function matchColumns(headerValues, schema, candidatesPerCol = null) {
  const schemaFields = normalizeSchema(schema);
  const matched = [];
  const matchedByField = new Map();
  const duplicates = [];
  const duplicateMap = new Map();
  const unknown = [];
  const warnings = [];

  for (let index = 0; index < headerValues.length; index++) {
    const rawText = cleanCellText(headerValues[index]);
    const cands = candidatesPerCol?.[index]?.length ? candidatesPerCol[index] : [rawText];
    if (!rawText && !cands.length) continue;

    const hit = matchColumnHeader(cands, schemaFields);
    if (!hit) {
      if (rawText) {
        unknown.push({ sourceHeader: rawText, columnIndex: index });
        if (!isSilentExtraHeader(rawText)) {
          warnings.push({
            type: 'unknown_column',
            sourceHeader: rawText,
            columnIndex: index,
            message: `Kolom tambahan "${rawText}" tidak dikenal dan diabaikan.`,
          });
        }
      }
      continue;
    }

    const { col, fuzzy, distance, rank = 2 } = hit;
    if (matchedByField.has(col.field)) {
      const prev = matchedByField.get(col.field);
      // Bila kecocokan sebelumnya hanya alias umum "No" dan sekarang ditemukan label spesifik (mis. "No Jembatan"), promosikan kolom spesifik.
      if ((prev.rank ?? 2) < rank) {
        const prevIdx = matched.indexOf(prev);
        if (prevIdx >= 0) matched.splice(prevIdx, 1);
        if (prev.sourceHeader) {
          unknown.push({ sourceHeader: prev.sourceHeader, columnIndex: prev.columnIndex });
        }
        matchedByField.delete(col.field);
      } else if ((prev.rank ?? 2) > rank || rank === 0) {
        if (rawText) {
          unknown.push({ sourceHeader: rawText, columnIndex: index });
          if (rank === 0) {
            warnings.push({
              type: 'unknown_column',
              sourceHeader: rawText,
              columnIndex: index,
              message: `Kolom "${rawText}" diabaikan karena "${col.label}" sudah dibaca dari kolom "${prev.sourceHeader}".`,
            });
          }
        }
        continue;
      } else {
        let dup = duplicateMap.get(col.field);
        if (!dup) {
          dup = {
            field: col.field,
            label: col.label,
            headers: [prev.sourceHeader],
            indices: [prev.columnIndex],
          };
          duplicateMap.set(col.field, dup);
          duplicates.push(dup);
        }
        dup.headers.push(rawText);
        dup.indices.push(index);
        continue;
      }
    }

    const entry = {
      field: col.field,
      label: col.label,
      wajib: col.wajib,
      jenis: col.jenis,
      sourceHeader: rawText,
      columnIndex: index,
      fuzzy,
      distance,
      rank,
    };
    matched.push(entry);
    matchedByField.set(col.field, entry);

    if (fuzzy) {
      warnings.push({
        type: 'fuzzy_header',
        field: col.field,
        label: col.label,
        sourceHeader: rawText,
        columnIndex: index,
        message: `Kolom "${rawText}" dibaca sebagai "${col.label}".`,
      });
    }
  }

  const missingRequired = schemaFields.filter((col) => col.wajib && !matchedByField.has(col.field));
  const missingOptional = schemaFields.filter((col) => !col.wajib && !matchedByField.has(col.field));
  const presentFields = schemaFields
    .filter((col) => matchedByField.has(col.field))
    .map((col) => col.field);

  const exactCount = matched.filter((m) => !m.fuzzy).length;
  const fuzzyCount = matched.length - exactCount;
  const requiredMatchedCount = matched.filter((m) => m.wajib).length;
  const score = exactCount * 10 + fuzzyCount * 6 + requiredMatchedCount * 5 - duplicates.length * 8;

  return {
    matched,
    presentFields,
    missingRequired,
    missingOptional,
    duplicates,
    unknown,
    warnings,
    exactCount,
    fuzzyCount,
    requiredMatchedCount,
    score,
  };
}

/** Mencocokkan kolom persen untuk bidang kondisi/perkerasan yang tidak punya kolom panjang. */
function matchPercentColumns(matched, schemaFields, headers, levelsPerCol = []) {
  const used = new Set(matched.map((m) => m.columnIndex));
  const found = [];
  headers.forEach((header, columnIndex) => {
    const levels = levelsPerCol[columnIndex]?.length ? levelsPerCol[columnIndex] : [header];
    if (used.has(columnIndex) || !levels.some(isPercentHeader)) return;
    const names = levels.map((level) => String(level).replace(/%|\bpersen(?:tase)?\b/gi, ' ')).filter((level) => normalizeColumnName(level));
    const open = schemaFields.filter((col) => col.grup && ![...matched, ...found].some((m) => m.field === col.field));
    const hit = names.length ? matchColumnHeader([names[names.length - 1], names.join(' ')], open) : null;
    if (hit) {
      found.push({ field: hit.col.field, label: hit.col.label, wajib: hit.col.wajib, jenis: hit.col.jenis, sourceHeader: cleanCellText(header), columnIndex, fuzzy: false, distance: 0, rank: 1 });
    }
  });
  return found;
}

/**
 * Mencari baris header terbaik pada `maxScanRows` (default 15) baris pertama,
 * mendukung baik header 1 baris maupun header merged bertingkat (2–3 baris).
 */
export function detectHeaderRow(rows, schema, maxScanRows = MAX_HEADER_SCAN_ROWS) {
  const schemaFields = normalizeSchema(schema);
  const limit = Math.min(rows.length, maxScanRows);
  let best = null;

  for (let i = 0; i < limit; i++) {
    const item = rows[i];
    const values = Array.isArray(item) ? item : (item?.values ?? []);
    const rowNumber = Array.isArray(item) ? i + 1 : (Number(item?.rowNumber) || i + 1);

    for (const span of [1, 2, 3]) {
      if (i + span > limit) continue;
      if (span > 1) {
        const lastRowVals = Array.isArray(rows[i + span - 1])
          ? rows[i + span - 1]
          : (rows[i + span - 1]?.values ?? []);
        if (looksLikeDataRow(lastRowVals)) continue;
        // Judul tabel ("DAFTAR RUAS JALAN ...") bukan induk header bertingkat.
        if (new Set(values.map(cleanCellText).filter(Boolean)).size < 2) continue;
      }

      const { displayHeaders, candidatesPerCol, levelsPerCol } = span === 1
        ? { displayHeaders: values.map(cleanCellText), candidatesPerCol: null, levelsPerCol: null }
        : combineMultiRowHeaders(rows.slice(i, i + span));

      const result = matchColumns(displayHeaders, schemaFields, candidatesPerCol);
      const levels = levelsPerCol ?? displayHeaders.map((txt) => (txt ? [txt] : []));
      const percentMatched = matchPercentColumns(result.matched, schemaFields, displayHeaders, levels);
      result.score += percentMatched.length * 6;
      if (result.matched.length === 0) continue;

      const lastRowNumber = span === 1
        ? rowNumber
        : (Array.isArray(rows[i + span - 1]) ? i + span : (Number(rows[i + span - 1]?.rowNumber) || i + span));

      const isBetter = !best
        || result.score > best.score
        || (result.score === best.score && result.matched.length > best.matched.length)
        || (result.score === best.score && result.matched.length === best.matched.length && span < best.rowSpan);

      if (isBetter) {
        best = {
          rowIndex: i,
          dataStartIndex: i + span,
          rowSpan: span,
          rowNumber,
          headerEndRow: lastRowNumber,
          headers: displayHeaders,
          levelsPerCol: levels,
          percentMatched,
          ...result,
        };
      }
    }
  }

  return best;
}

/**
 * Mendeteksi tahun pada baris keterangan di atas header (mis. "TAHUN : 2026").
 * Baris berlabel "TAHUN" didahulukan daripada baris lain yang sekadar memuat kata tahun,
 * misalnya nomor SK "NO : 901 TAHUN 2023".
 */
export function detectMetadataYear(rows, beforeRowIndex) {
  const limit = Math.min(rows.length, Math.max(0, beforeRowIndex));
  let titleYear = null;
  for (let i = 0; i < limit; i++) {
    const line = (Array.isArray(rows[i]) ? rows[i] : (rows[i]?.values ?? [])).map(cleanCellText).filter(Boolean).join(' ');
    const year = Number(line.match(/\btahun\b.*?\b(20\d{2})\b/i)?.[1] ?? line.match(/\b(20\d{2})\b.*?\btahun\b/i)?.[1]);
    if (!(year >= 2000 && year <= 2100)) continue;
    if (/^tahun\b/i.test(line)) return year;
    if (titleYear === null && !/^(?:no|nomor|nomer|sk|dasar)\b/i.test(line)) titleYear = year;
  }
  return titleYear;
}

const DIFF_SHEET_RE = /\b(?:perubahan|diff|selisih|revisi|draft|lama)\b/i;

function evaluateSheetYearFit(sheet, detection, preferredYear) {
  const name = String(sheet?.name ?? '');
  const nameYears = [...name.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
  const metaYear = detection ? detectMetadataYear(sheet?.rows ?? [], detection.rowIndex) : null;
  const isDiffSheet = DIFF_SHEET_RE.test(name);
  const isFinalSheet = /\bfinal\b/i.test(name);
  const latestSheetYear = Math.max(0, ...nameYears, metaYear ?? 0);
  const nonDiffBonus = isDiffSheet ? 0 : 1;

  let yearScore = 0;
  const pref = Number(preferredYear);
  if (Number.isInteger(pref) && pref >= 2000 && pref <= 2100) {
    if (nameYears.includes(pref) && nameYears.length === 1 && !isDiffSheet) {
      yearScore = isFinalSheet ? 5 : 4;
    } else if (metaYear === pref && !isDiffSheet && (!nameYears.length || nameYears.includes(pref))) {
      yearScore = 3;
    } else if (nameYears.includes(pref)) {
      yearScore = 2;
    } else if (metaYear === pref) {
      yearScore = 1;
    }
  }

  return { yearScore, nonDiffBonus, latestSheetYear };
}

/**
 * Memilih lembar kerja terlihat yang paling cocok dengan skema.
 * Lembar tersembunyi (`hidden: true`) diabaikan. Bila `preferredYear` diisi,
 * lembar yang cocok dengan tahun tujuan (dan bukan lembar Perubahan/selisih) diprioritaskan.
 */
export function selectBestSheet(sheets, schema, maxScanRows = MAX_HEADER_SCAN_ROWS, preferredYear = null) {
  const visible = sheets.filter((sheet) => !sheet.hidden);
  if (!visible.length) return null;

  let best = null;
  for (const sheet of visible) {
    const detection = sheet.detection !== undefined
      ? sheet.detection
      : detectHeaderRow(sheet.rows ?? [], schema, maxScanRows);
    const matchedRequired = detection ? detection.requiredMatchedCount : 0;
    const allRequiredPresent = detection ? detection.missingRequired.length === 0 : false;
    const score = detection ? detection.score : -1;
    const { yearScore, nonDiffBonus, latestSheetYear } = evaluateSheetYearFit(sheet, detection, preferredYear);

    const isBetter = !best
      || (allRequiredPresent && !best.allRequiredPresent)
      || (allRequiredPresent === best.allRequiredPresent && allRequiredPresent && yearScore > best.yearScore)
      || (allRequiredPresent === best.allRequiredPresent && (!allRequiredPresent || yearScore === best.yearScore) && matchedRequired > best.matchedRequired)
      || (allRequiredPresent === best.allRequiredPresent && (!allRequiredPresent || yearScore === best.yearScore) && matchedRequired === best.matchedRequired && allRequiredPresent && nonDiffBonus > best.nonDiffBonus)
      || (allRequiredPresent === best.allRequiredPresent && (!allRequiredPresent || yearScore === best.yearScore) && matchedRequired === best.matchedRequired && (!allRequiredPresent || nonDiffBonus === best.nonDiffBonus) && score > best.score)
      || (allRequiredPresent === best.allRequiredPresent && (!allRequiredPresent || yearScore === best.yearScore) && matchedRequired === best.matchedRequired && (!allRequiredPresent || nonDiffBonus === best.nonDiffBonus) && score === best.score && latestSheetYear > best.latestSheetYear);

    if (isBetter) {
      best = { sheet, detection, matchedRequired, allRequiredPresent, score, yearScore, nonDiffBonus, latestSheetYear };
    }
  }

  return best ? { sheet: best.sheet, detection: best.detection } : null;
}

/** Membentuk pesan galat jelas untuk kolom wajib yang hilang beserta contoh namanya. */
export function formatMissingRequiredError(missingRequired) {
  const items = missingRequired.map((col) => {
    const examples = [col.label];
    for (const a of col.alias) {
      if (normalizeColumnName(col.label) !== a && rawNormalize(col.label) !== a) {
        examples.push(a);
        break;
      }
    }
    return `${col.label} (contoh: ${examples.join(' / ')})`;
  });
  return `Kolom wajib tidak ditemukan: ${items.join(', ')}.`;
}

/** Membentuk pesan galat jelas untuk kolom ganda pada baris header. */
export function formatDuplicateColumnsError(duplicates) {
  const items = duplicates.map((d) => `${d.label} (${d.headers.map((h) => `"${h}"`).join(', ')})`);
  return `Ditemukan kolom ganda yang merujuk ke bidang yang sama: ${items.join('; ')}.`;
}
