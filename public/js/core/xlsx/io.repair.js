/**
 * Fungsi murni (tanpa DOM) yang membetulkan tabel rusak dari isi datanya, tanpa bertanya kepada pengguna:
 * - judul kolom hilang, tidak bermakna, tertukar, atau bergeser dari datanya
 * - kolom ganda untuk bidang yang sama
 * - baris yang selnya bergeser dan baris kembar
 *
 * Pegangan utamanya adalah aturan data itu sendiri: jumlah panjang perkerasan dan jumlah panjang kondisi
 * selalu sama dengan panjang ruas, sedangkan jembatan selalu memuat pasangan tipe dan kondisi.
 */
import { isSilentExtraHeader } from './io.normalize.js';
import { parseLocaleNumber } from './io.smart.js';

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const number = (value) => (/^[-–—]$/.test(text(value)) ? 0 : parseLocaleNumber(value));
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? null;

export const KONDISI_RE = /^(?:[0-5]|b|s|rr|rb|baik|sedang|rusak\s*ringan|rusak\s*berat|runtuh)$/i;
const KONDISI_PANJANG_RE = /^(?:baik|sedang|rusak\s*ringan|rusak\s*berat|runtuh)$/i;
const KOMPONEN = ['atas', 'bawah', 'fondasi', 'lantai'];
const PERKERASAN = ['hotmix', 'lapen', 'beton', 'telford', 'tanah'];
const KONDISI = ['baik', 'sedang', 'rusak_ringan', 'rusak_berat'];

const isWords = (cell) => /[a-z]{2}/i.test(cell) && number(cell) === null;
const isTipe = (cell) => /[a-z]/i.test(cell) && number(cell) === null && !KONDISI_PANJANG_RE.test(cell);
const isPositive = (cell) => number(cell) > 0;

const isRuas = (schema) => schema.some((col) => col.field === 'hotmix');
const isJembatan = (schema) => schema.some((col) => col.field === 'bentang');

/** Syarat isi sel per bidang; hanya bidang yang isinya khas. */
function cellTests(schema) {
  const tests = new Map();
  const keyCol = schema.find((col) => col.utama);
  if (isRuas(schema)) {
    tests.set('id', (cell) => keyCol.utama.test(cell));
    tests.set('nama', isWords);
    tests.set('panjang', isPositive);
    tests.set('lebar', isPositive);
    [...PERKERASAN, ...KONDISI].forEach((field) => tests.set(field, (cell) => number(cell) >= 0 && number(cell) !== null));
  } else if (isJembatan(schema)) {
    tests.set('no', (cell) => keyCol.utama.test(cell));
    tests.set('nama', isWords);
    tests.set('panjang', isPositive);
    tests.set('lebar', isPositive);
    tests.set('bentang', (cell) => Number.isInteger(number(cell)) && number(cell) > 0 && number(cell) <= 60);
    KOMPONEN.forEach((k) => {
      tests.set(`tipe_${k}`, isTipe);
      tests.set(`kondisi_${k}`, (cell) => KONDISI_RE.test(cell));
    });
  }
  const kecamatan = schema.find((col) => col.field === 'kecamatan')?.pola;
  if (tests.size && kecamatan) tests.set('kecamatan', (cell) => kecamatan.test(cell));
  return tests;
}

/** Jumlah bagian cocok dengan panjang ruas: km dengan km, m dengan km, atau persen. */
const sumMatches = (sum, length, allowPercent = true) => {
  const near = (a, b) => Math.abs(a - b) <= Math.max(0.0111, b * 0.005);
  return near(sum, length) || near(sum / 1000, length) || near(sum, length / 1000)
    || (allowPercent && (Math.abs(sum - 100) <= 1 || Math.abs(sum - 1) <= 0.01));
};

/** Bagian baris yang jumlah `cols`-nya cocok dengan kolom panjang `p`. */
function sumFit(rows, p, cols, allowPercent = true) {
  let total = 0;
  let hits = 0;
  for (const row of rows) {
    const length = number(row[p]);
    if (!(length > 0)) continue;
    const sum = cols.reduce((acc, c) => acc + (number(row[c]) ?? 0), 0);
    if (!(sum > 0)) continue;
    total++;
    if (sumMatches(sum, length, allowPercent)) hits++;
  }
  return total >= Math.min(3, rows.length) ? hits / total : 0;
}

const columnCells = (rows, c) => rows.map((row) => text(row[c])).filter(Boolean);
const share = (cells, test) => (cells.length ? cells.filter(test).length / cells.length : 0);
const isNumericColumn = (rows, c) => {
  const cells = columnCells(rows, c);
  return cells.length > 0 && share(cells, (cell) => number(cell) !== null) >= 0.9;
};

/**
 * Bagian baris yang nilai kolomnya sama dengan data tersimpan untuk nomor yang sama;
 * null bila pembandingnya terlalu sedikit.
 */
function knownFit(rows, keyCol, c, field, known) {
  if (keyCol === undefined || !known?.size) return null;
  let total = 0;
  let hits = 0;
  for (const row of rows) {
    const stored = known.get(text(row[keyCol]))?.[field];
    if (stored === undefined || stored === null) continue;
    total++;
    const value = number(row[c]);
    if (value !== null ? Math.abs(value - Number(stored)) <= 0.011 : text(row[c]).toLowerCase() === text(stored).toLowerCase()) hits++;
  }
  return total >= 5 ? hits / total : null;
}

/**
 * Membetulkan pasangan bidang–kolom dari isi data.
 * @param {object[]} matched pasangan hasil baca judul kolom; entri `fixed` (pilihan pengguna) tidak diubah
 * @param {any[][]} rows contoh baris di bawah judul
 * @param {Map<string, object>|null} known data tersimpan berdasarkan nomor
 */
export function repairColumns(matched, schema, headers, rows, known = null) {
  const tests = cellTests(schema);
  const warnings = [];
  const width = Math.max(0, ...rows.map((row) => row.length));
  const usable = rows.filter((row) => row.filter((v) => text(v)).length >= 4);
  if (!tests.size || !usable.length) return { matched, warnings, shift: 0 };
  const data = usable.slice(0, 60);
  const defs = new Map(schema.map((col) => [col.field, col]));
  const keyField = schema.find((col) => col.utama).field;

  let shift = 0;
  let result = matched.map((m) => ({ ...m }));
  const at = (field) => result.find((m) => m.field === field)?.columnIndex;
  const owner = (c) => result.find((m) => m.columnIndex === c);
  const isFree = (c) => !owner(c);
  const title = (c) => text(headers[c]);
  const fitAt = (field, c) => {
    const cells = columnCells(data, c);
    return share(cells, tests.get(field)) * Math.min(1, cells.length / data.length + 0.2);
  };
  const assign = (field, c, reason) => {
    const def = defs.get(field);
    const previous = at(field);
    if (previous === c || result.find((m) => m.field === field)?.fixed) return;
    // Judul yang ternyata milik bidang lain juga membawa satuan yang salah.
    const wrongTitle = Boolean(owner(c)) || titledAs.get(c) !== undefined;
    result = result.filter((m) => m.field !== field && (m.columnIndex !== c || m.fixed));
    const sourceHeader = title(c) || `Kolom ${c + 1}`;
    result.push({ field, label: def.label, wajib: def.wajib, jenis: def.jenis, sourceHeader, columnIndex: c, fuzzy: true, distance: 0, rank: 1, inferred: true, ignoreUnit: wrongTitle });
    warnings.push({ type: 'auto_repair', field, label: def.label, sourceHeader, columnIndex: c, message: `${title(c) ? `Kolom "${title(c)}"` : `Kolom ke-${c + 1} (tanpa judul)`} dibaca sebagai "${def.label}" ${reason}.` });
  };
  const release = (field) => { result = result.filter((m) => m.field !== field || m.fixed); };

  /* 1. Seluruh judul bergeser satu atau dua kolom dari datanya. */
  const required = result.filter((m) => tests.has(m.field) && defs.get(m.field).wajib && !m.inferred);
  const layoutFit = (offset) => {
    const scores = required.map((m) => fitAt(m.field, m.columnIndex + offset));
    return scores.reduce((a, b) => a + b, 0) / scores.length;
  };
  if (required.length >= 3 && !result.some((m) => m.fixed)) {
    const base = layoutFit(0);
    const best = [-1, 1, -2, 2].map((offset) => ({ offset, fit: layoutFit(offset) })).reduce((a, b) => (b.fit > a.fit ? b : a));
    if (base < 0.85 && best.fit >= 0.9 && best.fit > base + 0.15) {
      shift = best.offset;
      result = result
        .map((m) => (m.inferred ? m : { ...m, columnIndex: m.columnIndex + best.offset }))
        .filter((m, _, all) => m.columnIndex >= 0 && m.columnIndex < width
          && (m.inferred || !all.some((other) => other.inferred && other.columnIndex === m.columnIndex)));
      headers = Array.from({ length: width }, (_, c) => headers[c - best.offset] ?? '');
      warnings.push({ type: 'header_shifted', message: `Judul kolom bergeser ${Math.abs(best.offset)} kolom dari datanya; posisinya dibetulkan otomatis.` });
    }
  }

  const titledAs = new Map(result.map((m) => [m.columnIndex, m.field]));
  const numeric = Array.from({ length: width }, (_, c) => c).filter((c) => isNumericColumn(data, c));

  /* 2. Kolom nama dan nomor. */
  const repairIdentity = () => {
    const wordColumns = Array.from({ length: width }, (_, c) => c)
      .filter((c) => share(columnCells(data, c), isWords) >= 0.8 && columnCells(data, c).length >= data.length * 0.7);
    if (at('nama') === undefined) {
      const candidates = wordColumns.filter((c) => isFree(c)
        && new Set(columnCells(data, c)).size >= Math.min(data.length, 40) * 0.6
        && share(columnCells(data, c), (cell) => tests.get('kecamatan')?.(cell) || KONDISI_RE.test(cell)) < 0.3);
      const afterKey = candidates.filter((c) => at(keyField) === undefined || c > at(keyField));
      if (candidates.length) assign('nama', (afterKey.length ? afterKey : candidates)[0], 'karena berisi nama');
    }
    if (keyField === 'id' && at('id') === undefined && at('nama') !== undefined) {
      const candidates = numeric.filter((c) => {
        const cells = columnCells(data, c);
        const sequential = cells.every((cell, i) => Number(cell) === i + 1);
        return isFree(c) && !title(c).match(/urut/i) && cells.length >= data.length * 0.9 && new Set(cells).size === cells.length
          && cells.every((cell) => /^\d{1,4}$/.test(cell)) && !sequential
          && (!known?.size || share(cells, (cell) => known.has(cell)) >= 0.5);
      });
      const nearName = candidates.filter((c) => c < at('nama')).pop() ?? candidates[0];
      if (nearName !== undefined) assign('id', nearName, 'karena berisi nomor yang unik');
    }
  };

  /* 3. Ruas jalan: panjang, perkerasan, dan kondisi saling membuktikan lewat jumlahnya. */
  const repairRuas = () => {
    const groups = [PERKERASAN, KONDISI];
    const cols = (group) => group.map(at).filter((c) => c !== undefined);
    const complete = (group) => cols(group).length === group.length;
    const proves = (p, group, allowPercent = false) => cols(group).length >= 2 && sumFit(data, p, cols(group), allowPercent) >= 0.7;
    const provesAny = (p, allowPercent) => groups.some((group) => proves(p, group, allowPercent));
    const block = (p, start, size, stride) => {
      const list = Array.from({ length: size }, (_, i) => start + i * stride);
      return list.every((c) => c < width && c !== p && (numeric.includes(c) || !columnCells(data, c).length)) ? list : null;
    };
    const findBlock = (p, group, from, allow) => {
      for (const stride of [1, 2]) {
        for (let start = from; start < width; start++) {
          const list = block(p, start, group.length, stride);
          if (list?.every(allow) && sumFit(data, p, list) >= 0.85) return list;
        }
      }
      return null;
    };

    const p = at('panjang');
    if (p === undefined || !provesAny(p, true)) {
      const proven = numeric.filter((c) => c !== p && !groups.flat().includes(owner(c)?.field) && !owner(c)?.fixed && provesAny(c, false));
      const target = proven[0];
      if (target !== undefined) {
        const swapped = owner(target)?.field === 'lebar';
        assign('panjang', target, 'karena sama dengan jumlah panjang kondisi/perkerasan');
        if (swapped && p !== undefined) assign('lebar', p, 'karena judulnya tertukar dengan panjang');
      } else if (groups.every((group) => cols(group).length < 2)) {
        // Tanpa judul sama sekali: cari panjang yang diikuti blok perkerasan lalu blok kondisi.
        for (const candidate of p === undefined ? numeric.filter(isFree) : [p]) {
          for (let start = candidate + 1; start < width && at('hotmix') === undefined; start++) {
            const surface = block(candidate, start, PERKERASAN.length, 1);
            if (!surface || sumFit(data, candidate, surface, false) < 0.85) continue;
            const condition = findBlock(candidate, KONDISI, surface[surface.length - 1] + 1, () => true);
            if (!condition) continue;
            assign('panjang', candidate, 'karena sama dengan jumlah panjang kondisi/perkerasan');
            PERKERASAN.forEach((field, i) => assign(field, surface[i], 'dari urutan dan jumlahnya'));
            KONDISI.forEach((field, i) => assign(field, condition[i], 'dari urutan dan jumlahnya'));
          }
          if (at('hotmix') !== undefined) break;
        }
      }
    }

    const length = at('panjang');
    if (length === undefined) return;
    for (const group of groups) {
      if (complete(group)) continue;
      const found = cols(group);
      const allow = (c) => isFree(c) || group.includes(owner(c).field);
      // Blok lengkap yang tidak bertentangan dengan anggota yang judulnya sudah dikenali.
      let list = null;
      for (const stride of [1, 2]) {
        for (let start = 0; start < width && !list; start++) {
          const candidate = block(length, start, group.length, stride);
          if (!candidate?.every(allow)) continue;
          if (!group.every((field, i) => at(field) === undefined || at(field) === candidate[i])) continue;
          if (found.length < 2 && candidate.some((c) => title(c) && isSilentExtraHeader(title(c)))) continue;
          if (sumFit(data, length, candidate) >= 0.85) list = candidate;
        }
      }
      list?.forEach((c, i) => { if (at(group[i]) === undefined) assign(group[i], c, 'dari urutan dan jumlahnya'); });
    }

    const lebar = at('lebar');
    if (lebar === undefined) {
      const first = Math.min(...groups.flatMap(cols), width);
      const plausible = numeric.filter((c) => {
        const value = median(columnCells(data, c).map(number).filter((v) => v > 0));
        return isFree(c) && value >= 1 && value <= 60 && !/lajur|jalur|bahu|trotoar|volume|luas|tahun|%/i.test(title(c));
      });
      const matching = plausible.map((c) => ({ c, fit: knownFit(data, at(keyField), c, 'lebar', known) }));
      const known1 = matching.filter(({ fit }) => fit >= 0.6).sort((a, b) => b.fit - a.fit)[0];
      const between = matching.filter(({ c, fit }) => c > length && c < first && (fit === null || fit >= 0.3));
      if (known1) assign('lebar', known1.c, 'karena sama dengan data tersimpan');
      else if (between.length === 1) assign('lebar', between[0].c, 'dari letak dan nilainya');
    }
  };

  /* 4. Jembatan: empat pasang tipe–kondisi dan tiga ukuran di depannya. */
  const repairJembatan = () => {
    const kinds = Array.from({ length: width }, (_, c) => {
      const cells = columnCells(data, c);
      if (cells.length < data.length * 0.5) return '';
      return `${share(cells, isTipe) >= 0.8 ? 'T' : ''}${share(cells, (cell) => KONDISI_RE.test(cell)) >= 0.8 ? 'K' : ''}`;
    });
    const tipe = KOMPONEN.map((k) => `tipe_${k}`);
    const kondisi = KOMPONEN.map((k) => `kondisi_${k}`);
    const patterns = [
      KOMPONEN.flatMap((_, i) => [tipe[i], kondisi[i]]),
      [...tipe, ...kondisi],
      KOMPONEN.flatMap((_, i) => [kondisi[i], tipe[i]]),
    ];
    const isBroken = (field) => at(field) === undefined || fitAt(field, at(field)) < 0.5;
    if (patterns[0].some(isBroken)) {
      search: for (const pattern of patterns) {
        for (let start = 0; start + pattern.length <= width; start++) {
          const fits = pattern.every((field, i) => kinds[start + i].includes(field.startsWith('tipe') ? 'T' : 'K')
            && (isFree(start + i) || patterns[0].includes(owner(start + i).field)));
          const agrees = pattern.every((field, i) => isBroken(field) || at(field) === start + i);
          if (!fits || !agrees) continue;
          const moved = pattern.filter((field, i) => at(field) !== start + i);
          moved.forEach(release);
          pattern.forEach((field, i) => assign(field, start + i, 'dari urutan dan isinya'));
          break search;
        }
      }
    }

    const sizes = ['panjang', 'lebar', 'bentang'];
    const missing = sizes.filter((field) => at(field) === undefined);
    if (!missing.length) return;
    const low = Math.max(at('no') ?? -1, at('nama') ?? -1);
    const high = Math.min(...patterns[0].map((field) => at(field) ?? width));
    const free = numeric.filter((c) => isFree(c) && c > low && c < high && !/tahun|sta\b/i.test(title(c)));
    if (free.length !== missing.length) return;
    const ordered = sizes.map((field) => at(field) ?? free[missing.indexOf(field)]);
    const valid = ordered.every((c, i) => i === 0 || c > ordered[i - 1])
      && missing.every((field, i) => fitAt(field, free[i]) >= 0.8 && (knownFit(data, at('no'), free[i], field, known) ?? 1) >= 0.3);
    if (valid) missing.forEach((field, i) => assign(field, free[i], 'dari letak dan isinya'));
  };

  repairIdentity();
  if (isRuas(schema)) repairRuas();
  else repairJembatan();
  repairIdentity();
  return { matched: result, warnings, shift };
}

/**
 * Memilih satu dari beberapa kolom yang berjudul sama. Mengembalikan indeks kolom, atau null bila
 * isinya sama-sama masuk akal tetapi berbeda sehingga pengguna perlu memilih.
 */
export function pickDuplicateColumn(duplicate, matched, schema, rows, known = null) {
  const { field, indices } = duplicate;
  const data = rows.filter((row) => row.filter((v) => text(v)).length >= 4).slice(0, 60);
  const test = cellTests(schema).get(field) ?? (() => true);
  const at = (name) => matched.find((m) => m.field === name)?.columnIndex;
  const keyField = schema.find((col) => col.utama)?.field;
  const score = (c) => {
    const cells = columnCells(data, c);
    const filled = data.length ? cells.length / data.length : 0;
    const proof = field === 'panjang' && isRuas(schema)
      ? Math.max(...[PERKERASAN, KONDISI].map((group) => {
        const cols = group.map(at).filter((i) => i !== undefined);
        return cols.length >= 2 ? sumFit(data, c, cols, false) : 0;
      }))
      : 0;
    return { c, filled, fit: share(cells, test) * filled, proof, stored: knownFit(data, at(keyField), c, field, known) ?? 0 };
  };
  const scored = indices.map(score).sort((a, b) => (b.proof - a.proof) || (b.fit - a.fit));
  const [first, second] = scored;
  const same = data.every((row) => {
    const [a, b] = [text(row[first.c]), text(row[second.c])];
    return !a || !b || a === b || (number(a) !== null && number(a) === number(b));
  });
  if (same || first.proof - second.proof >= 0.3 || first.fit - second.fit >= 0.5) return first.c;
  const byStored = [...scored].sort((a, b) => b.stored - a.stored);
  if (byStored[0].stored - byStored[1].stored >= 0.3) return byStored[0].c;
  return schema.find((col) => col.field === field)?.wajib ? null : indices[0];
}

/** Menilai satu baris terhadap pasangan kolom: jumlah syarat yang gagal pada kolom wajib dan jumlah ruas. */
function rowProblems(values, matched, tests, schema) {
  let problems = 0;
  for (const m of matched) {
    const test = tests.get(m.field);
    if (!test) continue;
    const cell = text(values[m.columnIndex]);
    if (cell ? !test(cell) : m.wajib) problems++;
  }
  if (isRuas(schema)) {
    const at = (field) => matched.find((m) => m.field === field)?.columnIndex;
    const length = number(values[at('panjang')]);
    for (const group of [PERKERASAN, KONDISI]) {
      const cols = group.map(at);
      if (cols.includes(undefined)) continue;
      const sum = cols.reduce((acc, c) => acc + (number(values[c]) ?? 0), 0);
      if (!(length > 0) || !sumMatches(sum, length)) problems++;
    }
  }
  return problems;
}

/**
 * Membetulkan baris yang sebagian selnya bergeser ke kanan (ada sel kosong tersisip) atau ke kiri
 * (sel kecamatan terhapus). Hanya diterapkan bila hasilnya memenuhi semua syarat isi.
 */
export function repairShiftedRows(rows, matched, schema) {
  const tests = cellTests(schema);
  const checked = matched.filter((m) => tests.has(m.field));
  const repaired = [];
  if (checked.filter((m) => m.wajib).length < 3) return { rows, repaired };
  const kecamatan = matched.find((m) => m.field === 'kecamatan')?.columnIndex;
  const last = Math.max(...checked.map((m) => m.columnIndex));

  const fixed = rows.map((row) => {
    const { values } = row;
    if (values.filter((v) => text(v)).length < checked.length * 0.6) return row;
    if (!rowProblems(values, matched, tests, schema)) return row;
    const attempts = [];
    for (let c = 0; c <= last; c++) {
      for (let size = 1; size <= 3 && !text(values[c + size - 1]); size++) {
        attempts.push([...values.slice(0, c), ...values.slice(c + size)]);
      }
    }
    if (kecamatan !== undefined) attempts.push([...values.slice(0, kecamatan), '', ...values.slice(kecamatan)]);
    const good = attempts.find((attempt) => !rowProblems(attempt, matched, tests, schema));
    if (!good) return row;
    repaired.push(row.rowNumber);
    return { ...row, values: good };
  });
  return { rows: fixed, repaired };
}

/** Membuang baris yang nomor dan seluruh isinya sama persis dengan baris sebelumnya. */
export function dropTwinRows(rows, keyField) {
  const seen = new Set();
  const dropped = [];
  const kept = rows.filter(({ _row, ...item }) => {
    if (!text(item[keyField])) return true;
    const signature = JSON.stringify(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)));
    if (!seen.has(signature)) {
      seen.add(signature);
      return true;
    }
    dropped.push(_row);
    return false;
  });
  return { rows: kept, dropped };
}
