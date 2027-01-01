import { esc } from '../../core/dom.js';
import { notify } from '../../core/ui.js';
import { downloadTableXlsx } from '../../core/xlsx/table.js';
import { rowLabel } from './io.read.js';

const ERROR_REPORT_COLUMNS = [
  ['row', 'Baris'],
  ['column', 'Kolom (di Excel)'],
  ['value', 'Nilai'],
  ['message', 'Masalah'],
];

// Pemetaan dan preset dari versi lama tidak dipakai lagi.
try {
  ['si_jalan_col_maps_v1', 'si_jalan_import_presets_v1'].forEach((key) => localStorage.removeItem(key));
} catch {
  // Abaikan jika localStorage dibatasi.
}

/** Dialog tempel tabel langsung dari clipboard (Excel / Google Sheets / CSV / TSV). */
export function showPasteTableDialog({ title }) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ui-dialog ui-dialog-wide';
    dialog.innerHTML = `
      <div class="ui-dialog-head">
        <h3>Tempel Tabel: ${esc(title)}</h3>
        <button type="button" class="ui-dialog-x" data-close aria-label="Tutup">&times;</button>
      </div>
      <div class="ui-dialog-body">
        <p class="mut" style="margin-top:0">
          Salin baris tabel dari Excel / Google Sheets (beserta header kolomnya), lalu tempel (<code>Ctrl+V</code>) ke kotak di bawah. Mendukung pemisah Tab, Koma (,), maupun Titik Koma (;).
        </p>
        <textarea id="paste-box" rows="12" style="width:100%;font:12.5px/1.4 Consolas, monospace;padding:10px;border:1px solid #c5ccd8;border-radius:6px" placeholder="Tempel (Ctrl+V) data tabel di sini..."></textarea>
        <div class="err" id="paste-err" style="text-align:left"></div>
      </div>
      <div class="ui-dialog-foot">
        <button type="button" class="w" data-cancel>Batal</button>
        <button type="button" id="paste-next">Proses &amp; Pratinjau</button>
      </div>`;

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };

    dialog.querySelector('[data-close]')?.addEventListener('click', () => finish(null));
    dialog.querySelector('[data-cancel]')?.addEventListener('click', () => finish(null));
    dialog.querySelector('#paste-next')?.addEventListener('click', () => {
      const txt = dialog.querySelector('#paste-box').value;
      if (!txt.trim()) {
        dialog.querySelector('#paste-err').textContent = 'Tempel teks tabel terlebih dahulu.';
        return;
      }
      finish(txt);
    });
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) finish(null); });

    document.body.appendChild(dialog);
    dialog.showModal();
    dialog.querySelector('#paste-box').focus();
  });
}

function buildFieldLabelMap(parsed, schema) {
  const map = new Map([['kondisi', 'Kondisi'], ['perkerasan', 'Jenis Perkerasan'], ['tipe', 'Tipe Bangunan']]);
  for (const col of schema ?? []) {
    map.set(col.field, col.label);
  }
  for (const m of parsed?.matched ?? []) {
    const hdr = m.sourceHeader ?? m.header;
    if (m.field && hdr) {
      map.set(m.field, hdr);
    }
  }
  return map;
}

const choiceHtml = ({ name, value, title, detail = '' }) => `
  <label class="imp-choice">
    <input type="radio" name="${esc(name)}" value="${esc(value)}">
    <span><b>${esc(title)}</b>${detail ? `<small>${esc(detail)}</small>` : ''}</span>
  </label>`;

/** Dialog berisi satu atau beberapa pertanyaan pilihan; mengembalikan { nama: nilai } atau null bila dibatalkan. */
function askChoices({ title, intro, groups }) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ui-dialog';
    dialog.innerHTML = `
      <form method="dialog">
        <div class="ui-dialog-head">
          <h3>${esc(title)}</h3>
          <button type="button" class="ui-dialog-x" data-close aria-label="Tutup">&times;</button>
        </div>
        <div class="ui-dialog-body">
          <p class="mut" style="margin-top:0">${esc(intro)}</p>
          ${groups.map((group) => `
            <fieldset class="imp-question">
              <legend>${esc(group.question)}</legend>
              ${group.choices.map((choice) => choiceHtml({ name: group.name, ...choice })).join('')}
            </fieldset>`).join('')}
        </div>
        <div class="ui-dialog-foot">
          <button type="button" class="w" data-cancel>Batal</button>
          <button type="submit" id="imp-answer" disabled>Lanjutkan</button>
        </div>
      </form>`;

    const form = dialog.querySelector('form');
    const answers = () => Object.fromEntries(groups.map(({ name }) => [name, form.querySelector(`input[name="${name}"]:checked`)?.value]));
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };
    form.addEventListener('change', () => {
      dialog.querySelector('#imp-answer').disabled = Object.values(answers()).includes(undefined);
    });
    form.addEventListener('submit', (event) => { event.preventDefault(); finish(answers()); });
    dialog.querySelector('[data-close]').addEventListener('click', () => finish(null));
    dialog.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

const NOT_IN_FILE = 'tidak-ada';

/**
 * Menjalankan pembacaan berkas dan hanya bertanya bila sistem benar-benar tidak dapat memastikan
 * letak kolom atau lembar datanya. Mengembalikan hasil baca, atau null bila pengguna membatalkan.
 * @param {(options: { answers: object, sheetName?: string }) => Promise<object>} read
 */
export async function readWithQuestions(read) {
  const answers = {};
  let sheetName;
  while (true) {
    try {
      return await read({ answers, ...(sheetName ? { sheetName } : {}) });
    } catch (error) {
      if (error.code === 'SHEET_QUESTION') {
        const picked = await askChoices({
          title: 'Pilih Lembar Data',
          intro: 'Berkas ini memuat beberapa lembar dengan data yang sama. Pilih satu lembar yang ingin diimpor.',
          groups: [{
            name: 'lembar',
            question: 'Lembar mana yang dipakai?',
            choices: error.sheets.map(({ name, count }) => ({ value: name, title: name, detail: `${count} baris data` })),
          }],
        });
        if (!picked) return null;
        sheetName = picked.lembar;
        continue;
      }
      if (error.code !== 'COLUMN_QUESTION') throw error;
      const { questions } = error;
      const unanswerable = questions.filter(({ options, canSkip }) => !options.length && !canSkip);
      if (unanswerable.length) {
        throw new Error(`Kolom ${unanswerable.map(({ label }) => `"${label}"`).join(', ')} tidak ada di berkas, padahal wajib diisi. Tambahkan kolomnya lalu impor lagi.`);
      }
      const picked = await askChoices({
        title: 'Bantu Kenali Kolom',
        intro: `Sebagian besar tabel sudah terbaca. Tinggal ${questions.length} hal yang belum pasti — tunjuk kolom yang isinya sesuai.`,
        groups: questions.map(({ field, label, canSkip, options }) => ({
          name: field,
          question: `Kolom mana yang berisi ${label}?`,
          choices: [
            ...options.map(({ column, title, samples }) => ({ value: String(column), title: title || `Kolom ke-${column + 1} (tanpa judul)`, detail: `Isinya: ${samples.join(' · ')}` })),
            ...(canSkip ? [{ value: NOT_IN_FILE, title: 'Tidak ada di berkas ini', detail: 'Nilai yang sudah tersimpan tidak diubah' }] : []),
          ],
        })),
      });
      if (!picked) return null;
      const sheet = answers[error.sheetName] ?? { chosen: {}, keepFields: [] };
      for (const [field, value] of Object.entries(picked)) {
        if (value === NOT_IN_FILE) sheet.keepFields.push(field);
        else sheet.chosen[field] = Number(value);
      }
      answers[error.sheetName] = sheet;
    }
  }
}

/** Meringkas catatan sejenis (mis. ratusan konversi koma desimal) menjadi satu baris. */
function groupNotes(notes, parsed) {
  const groups = new Map();
  for (const note of notes) {
    const key = note.message.replace(/"[^"]*"|\d[\d.,]*/g, '#');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(note);
  }
  return [...groups.values()].flatMap((group) => {
    const line = ({ row, message }) => (Number.isFinite(Number(row)) && !/\bbaris\b/i.test(message) ? `Baris ${rowLabel(row, parsed)}: ${message}` : message);
    if (group.length <= 3 || group[0].row === undefined) return group.map(line);
    const rows = new Set(group.map(({ row }) => row)).size;
    return [`${line(group[0])} Hal serupa pada ${rows} baris.`];
  });
}

/**
 * Menampilkan dialog pratinjau hasil dry-run impor beserta tabel galat
 * (Baris, Kolom, Nilai, Masalah) dan tombol unduh laporan galat.
 * Mengembalikan true (simpan), false (batal), atau 'skip' (lewati baris bermasalah lalu pratinjau ulang).
 */
export function showImportPreviewDialog({
  title,
  parsed,
  dryRunResult,
  schema = [],
  skippedRows = 0,
  skippable = false,
  targetYear = null,
}) {
  return new Promise((resolve) => {
    const labelMap = buildFieldLabelMap(parsed, schema);
    const notes = groupNotes([...(parsed?.warnings ?? []), ...(dryRunResult?.warnings ?? [])], parsed);
    const errors = Array.isArray(dryRunResult?.errors) ? dryRunResult.errors : [];
    const hasErrors = errors.length > 0 || dryRunResult?.valid === false;

    const errorRows = errors.map((err) => ({
      row: rowLabel(err.row, parsed),
      column: labelMap.get(err.field) ?? err.field ?? '—',
      value: err.value ?? '',
      message: err.message ?? 'Tidak valid.',
    }));

    const badRows = new Set(errors.map((err) => Number(err.row)).filter(Number.isFinite));
    const goodCount = (parsed?.rows ?? []).filter((row) => !badRows.has(row._row)).length;
    const canSkip = hasErrors && skippable && goodCount > 0 && errors.every((err) => Number.isFinite(Number(err.row)));

    const mappingSummary = (parsed?.matched ?? [])
      .map((m) => `<span class="tag-inline">${esc(m.sourceHeader ?? m.header ?? m.label)} &rarr; ${esc(labelMap.get(m.field) ?? m.label ?? m.field)}</span>`)
      .join(' ');

    const notesHtml = notes.length
      ? `<details class="imp-details" ${hasErrors ? '' : 'open'}>
          <summary>Catatan penyesuaian otomatis (${notes.length})</summary>
          <ul class="imp-warn-list">${notes.slice(0, 100).map((note) => `<li>${esc(note)}</li>`).join('')}
          ${notes.length > 100 ? `<li class="mut">...dan ${notes.length - 100} catatan lainnya.</li>` : ''}</ul>
        </details>`
      : '';

    const errorHtml = hasErrors
      ? `<div class="imp-err-wrap">
          <div class="top" style="margin:12px 0 8px">
            <b style="color:#a52a20">${badRows.size ? `${badRows.size} baris isinya perlu diperbaiki.` : `Ditemukan ${errorRows.length} masalah.`}</b>
            <button type="button" class="w sm" id="imp-dl-err">Unduh Laporan Galat (.xlsx)</button>
          </div>
          <p class="mut" style="margin:0 0 8px">${canSkip
            ? `Perbaiki di Excel lalu impor lagi, atau lewati dulu baris tersebut dan lanjutkan dengan ${goodCount} baris yang sudah benar.`
            : 'Perbaiki di Excel lalu impor lagi. Belum ada data yang disimpan.'}</p>
          <div class="imp-err-scroll">
            <table>
              <tr><th>Baris</th><th>Kolom (di Excel)</th><th>Nilai</th><th>Masalah</th></tr>
              ${errorRows.slice(0, 150).map((e) => `
                <tr>
                  <td class="n">${esc(e.row)}</td>
                  <td><b>${esc(e.column)}</b></td>
                  <td><code>${esc(e.value || '—')}</code></td>
                  <td>${esc(e.message)}</td>
                </tr>`).join('')}
            </table>
          </div>
          ${errorRows.length > 150 ? `<p class="mut">Menampilkan 150 dari ${errorRows.length} masalah. Unduh laporan galat untuk daftar lengkap.</p>` : ''}
        </div>`
      : '';

    const dialog = document.createElement('dialog');
    dialog.className = 'ui-dialog ui-dialog-wide';
    dialog.innerHTML = `
      <div class="ui-dialog-head">
        <h3>Pratinjau Impor ${esc(title)}</h3>
        <button type="button" class="ui-dialog-x" data-close aria-label="Tutup">&times;</button>
      </div>
      <div class="ui-dialog-body">
        <p class="mut" style="margin-top:0">
          <b>${parsed.rows.length} baris data</b> terbaca dari lembar <b>${esc(parsed.sheetName)}</b>${targetYear ? `, akan disimpan ke tahun <b>${esc(targetYear)}</b>` : ''}.${skippedRows ? ` <b>${skippedRows} baris bermasalah dilewati</b> dan data lamanya tidak diubah.` : ''}
        </p>
        ${targetYear && parsed.metadataYear && Number(parsed.metadataYear) !== Number(targetYear)
          ? `<p class="imp-year-mismatch"><b>Perhatian:</b> berkas ini berjudul Tahun ${esc(parsed.metadataYear)}, sedangkan data akan disimpan ke Tahun ${esc(targetYear)}. Batalkan dan ganti Tahun Tujuan bila tidak sesuai.</p>`
          : ''}
        <div class="g3" style="margin-bottom:12px">
          <div class="card" style="margin:0;padding:10px 12px"><small class="mut">Data baru</small><b style="display:block;font-size:20px;color:#1e6b3f">${dryRunResult.baru ?? 0}</b></div>
          <div class="card" style="margin:0;padding:10px 12px"><small class="mut">Diperbarui</small><b style="display:block;font-size:20px;color:#1e4e8c">${dryRunResult.diperbarui ?? 0}</b></div>
          <div class="card" style="margin:0;padding:10px 12px"><small class="mut">Tidak berubah</small><b style="display:block;font-size:20px;color:#5f6b7a">${dryRunResult.tidak_berubah ?? 0}</b></div>
        </div>
        <details class="imp-details">
          <summary>Kolom yang terbaca (${parsed.matched?.length ?? 0})</summary>
          <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">${mappingSummary}</div>
        </details>
        ${errorHtml}
        ${notesHtml}
      </div>
      <div class="ui-dialog-foot">
        <button type="button" class="w" data-cancel>${hasErrors ? 'Tutup' : 'Batal'}</button>
        ${canSkip ? `<button type="button" id="imp-skip">Lewati ${badRows.size} Baris &amp; Lanjutkan</button>` : ''}
        ${hasErrors ? '' : '<button type="button" id="imp-confirm">Simpan Impor</button>'}
      </div>`;

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };

    dialog.querySelector('[data-close]')?.addEventListener('click', () => finish(false));
    dialog.querySelector('[data-cancel]')?.addEventListener('click', () => finish(false));
    dialog.querySelector('#imp-skip')?.addEventListener('click', () => finish('skip'));
    dialog.querySelector('#imp-confirm')?.addEventListener('click', () => finish(true));
    dialog.querySelector('#imp-dl-err')?.addEventListener('click', () => {
      downloadTableXlsx(`laporan-galat-${title.toLowerCase().replace(/\s+/g, '-')}`, 'Laporan Galat', ERROR_REPORT_COLUMNS, errorRows);
      notify('Laporan galat Excel diunduh.', 'info');
    });
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) finish(false);
    });

    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

/** Menampilkan galat impor bila terjadi kesalahan tak terduga saat penyimpanan akhir. */
export function showImportErrorFallback(error, title, parsed = null, schema = []) {
  const errors = error?.details?.errors;
  if (Array.isArray(errors) && errors.length && parsed) {
    return showImportPreviewDialog({
      title,
      parsed,
      schema,
      dryRunResult: {
        valid: false,
        baru: 0,
        diperbarui: 0,
        tidak_berubah: 0,
        warnings: error.details?.warnings ?? [],
        errors,
      },
    });
  }
  const rows = error?.details?.rows;
  const msg = rows
    ? Object.entries(rows).map(([r, d]) => `Baris ${r}: ${Object.values(d).join('; ')}`).join(' | ')
    : (error?.message || 'Impor gagal.');
  notify(msg, 'error', { duration: 7000 });
  return Promise.resolve(false);
}
