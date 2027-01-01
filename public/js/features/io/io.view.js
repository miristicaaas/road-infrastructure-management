import { KONDISI } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { ICON } from '../../core/icons.js';
import { page } from '../../core/layout.js';
import { importMaxRows, isAdmin } from '../../core/session.js';
import { getInstansi } from '../../core/settings.js';
import { confirmDialog, notify } from '../../core/ui.js';
import { downloadTableXlsx, inspectWorkbook } from '../../core/xlsx/table.js';
import { refresh } from '../../core/router.js';
import { bindYearLockBanner, getActiveYear, invalidateYears, isYearLocked, loadYears, resolveYearParam, setActiveYear, yearLockBannerHtml, yearOptionLabel } from '../../core/year.js';
import { listJembatan } from '../jembatan/jembatan.api.js';
import { listRuas } from '../ruas/ruas.api.js';
import { openPurgeYearDialog } from '../tahun/tahun.purge.js';
import { listTrotoar } from '../trotoar/trotoar.api.js';
import { importData } from './io.api.js';
import { DATASET_ORDER, detectDatasets } from './io.detect.js';
import {
  readWithQuestions,
  showImportErrorFallback,
  showImportPreviewDialog,
  showPasteTableDialog,
} from './io.dialog.js';
import { downloadDd1, downloadDd2 } from './io.forms.js';
import { readAuto } from './io.read.js';
import {
  IO_SCHEMA,
  TROTOAR_COLUMNS,
} from './io.schema.js';

const sections = (data, year) => [
  {
    key: 'ruas',
    title: 'Ruas Jalan',
    keyField: 'id',
    form: {
      label: 'DD-1',
      download: (items, name = `FormDD1-Ruas-Jalan-${year}`) => downloadDd1(name, items, { tahun: year, kota: getInstansi().kota }),
    },
    yearScoped: true,
    description: `Tahun ${year} (${data.ruas.length} ruas). Ekspor mengikuti formulir DD-1. Impor membaca DD-1 maupun tabel lain: urutan/judul kolom berbeda, satuan meter, kondisi dalam persen, atau dikelompokkan per kecamatan.`,
    schema: IO_SCHEMA.ruas,
    items: data.ruas,
    mapRow: (item) => ({
      ...item,
      perkerasan: [item.hotmix ?? 0, item.lapen ?? 0, item.beton ?? 0, item.telford ?? 0, item.tanah ?? 0],
      kondisi: [item.baik ?? 0, item.sedang ?? 0, item.rusak_ringan ?? 0, item.rusak_berat ?? 0],
    }),
  },
  {
    key: 'jembatan',
    title: 'Jembatan',
    keyField: 'no',
    form: {
      label: 'DD-2',
      download: (items, name = `FormDD2-Jembatan-${year}`) => downloadDd2(name, items, { tahun: year, kota: getInstansi().kota }),
    },
    yearScoped: true,
    description: `Tahun ${year} (${data.jembatan.length} jembatan). Ekspor mengikuti formulir DD-2. Impor mendukung format DD-2 Lengkap, Ringkas 2022/2025, teks kondisi (Baik–Rusak Berat), multi-sheet, serta JPO tanpa ID Ruas.`,
    schema: IO_SCHEMA.jembatan,
    items: data.jembatan,
    mapRow: (item) => {
      const mapped = {
        ...item,
        tipe: [item.tipe_atas, item.tipe_bawah, item.tipe_fondasi, item.tipe_lantai],
        kondisi: [item.kondisi_atas, item.kondisi_bawah, item.kondisi_fondasi, item.kondisi_lantai]
          .map((value) => (value === '' ? null : value)),
      };
      if ('ruas_id' in item) mapped.ruas_id = item.ruas_id || null;
      return mapped;
    },
  },
  {
    key: 'trotoar',
    title: 'Trotoar',
    exportName: `trotoar-${year}`,
    yearScoped: true,
    description: `Tahun ${year} (${data.trotoar.length} kegiatan). Mendukung format Rekap Kegiatan Pembangunan Trotoar per tahun; Jalan & Kecamatan dibaca otomatis dari Nama Kegiatan. Nilai Kontrak & Nama Perusahaan diabaikan.`,
    columns: TROTOAR_COLUMNS,
    schema: IO_SCHEMA.trotoar,
    items: data.trotoar.map((item) => ({
      ...item,
      tahun: item.tahun ?? year,
      kondisi: KONDISI[item.kondisi ?? 0] ?? KONDISI[0],
    })),
    mapRow: (item) => ({ ...item }),
  },
];

const SECTION_LOOK = {
  ruas: { icon: 'ruas', tone: 'blue' },
  jembatan: { icon: 'jbt', tone: 'indigo' },
  trotoar: { icon: 'trotoar', tone: 'emerald' },
};

const IMPORT_ACCEPT = '.xlsx,.xlsm,.csv,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const renderSection = (section, yearLocked) => {
  const canImportHere = isAdmin() && !(section.yearScoped && yearLocked);
  const { icon: icoKey, tone } = SECTION_LOOK[section.key] ?? SECTION_LOOK.ruas;
  return `
  <article class="card transfer-card">
    <div class="transfer-head">
      <div class="kpi-ico tone-${tone}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${ICON[icoKey] ?? ''}</svg></div>
      <div>
        <h2>${esc(section.title)}</h2>
        <span class="transfer-count">${section.items.length} data tercatat</span>
      </div>
    </div>
    <p class="mut">${esc(section.description)}</p>
    <div class="transfer-actions">
      <button type="button" data-export="${section.key}">Ekspor Excel${section.form ? ` (${section.form.label})` : ''}</button>
      <button type="button" class="w" data-template="${section.key}">Unduh Template</button>
      ${canImportHere ? `<label class="btn w" for="${section.key}-file">Impor Excel / CSV</label>
        <input id="${section.key}-file" type="file" accept="${IMPORT_ACCEPT}" hidden>
        <button type="button" class="w" data-paste="${section.key}">Tempel Tabel</button>` : ''}
    </div>
    ${canImportHere
      ? '<p class="mut">Menampilkan pratinjau &amp; validasi sebelum menyimpan. Baris lain yang tidak ada di berkas tetap dipertahankan.</p>'
      : (isAdmin() && section.yearScoped && yearLocked
        ? '<p class="mut">Impor dinonaktifkan karena tahun terpilih sedang dikunci. Hanya Ekspor Excel dan Unduh Template yang tersedia.</p>'
        : '')}
  </article>`;
};

export async function ioView(params = []) {
  const { years, stats } = await loadYears();
  const year = resolveYearParam(params[0], years) ?? getActiveYear();
  setActiveYear(year);
  const locked = isYearLocked(year);
  const yearStat = stats.find((row) => Number(row.tahun) === year) ?? {
    tahun: year,
    ruas_count: 0,
    jembatan_count: 0,
    trotoar_count: 0,
    riwayat_count: 0,
    dokumen_trotoar_count: 0,
  };
  const hasYearData = (yearStat.ruas_count + yearStat.jembatan_count + yearStat.trotoar_count + yearStat.riwayat_count) > 0;

  const [ruas, jembatan, trotoar] = await Promise.all([
    listRuas(year),
    listJembatan(year),
    listTrotoar(year),
  ]);
  const data = { ruas, jembatan, trotoar };
  const allSections = sections(data, year);

  page('io', 'Ekspor dan Impor Data', `Tahun aktif ${year}${locked ? ' (Terkunci)' : ''} · Kelola data ruas jalan, jembatan, dan trotoar melalui Excel`, `
    ${yearLockBannerHtml(year)}
    <div class="card io-year-card">
      <div class="io-year-bar">
        <div>
          <label for="io-year">Tahun Tujuan Ekspor / Impor</label>
          <select id="io-year" aria-label="Pilih tahun ekspor dan impor">
            ${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${yearOptionLabel(y)}</option>`).join('')}
          </select>
        </div>
        <p class="mut" style="margin:0">
          Berlaku untuk <b>Ruas Jalan</b>, <b>Jembatan</b>, dan <b>Trotoar</b>. Bila berkas Excel memuat kolom opsional <code>Tahun</code> yang terisi, nilai pada baris tersebut digunakan (harus terdaftar di <a href="#tahun">Kelola Tahun</a>).
        </p>
        <div class="act-cell">
          <a class="btn w" href="#tahun">Kelola Tahun</a>
          ${isAdmin() && !locked && hasYearData
            ? `<button type="button" class="d w" id="io-purge-year">Hapus Data Tahun ${year}</button>`
            : ''}
        </div>
      </div>
    </div>
    ${isAdmin() && !locked ? `
      <div class="card io-smart-card">
        <div>
          <h2>Impor Pintar</h2>
          <p class="mut">Pilih satu atau beberapa berkas sekaligus. Jenis tabel (Ruas Jalan, Jembatan, Trotoar), letak judul, urutan kolom, dan satuannya dikenali otomatis, lalu ditampilkan pada pratinjau sebelum disimpan ke tahun ${year}.</p>
        </div>
        <label class="btn" for="io-smart-file">Pilih Berkas</label>
        <input id="io-smart-file" type="file" multiple accept="${IMPORT_ACCEPT}" hidden>
      </div>` : ''}
    <p class="mut">Tabel yang judulnya hilang, kolomnya bergeser, bertambah, atau tertukar dibetulkan otomatis. Hasilnya selalu ditampilkan di pratinjau sebelum disimpan; baris yang isinya salah dapat dilewati.</p>
    <div class="transfer-grid">${allSections.map((s) => renderSection(s, locked)).join('')}</div>`);

  bindYearLockBanner();

  $('#io-year').addEventListener('change', (event) => {
    location.hash = `io/${event.target.value}`;
  });

  $('#io-purge-year')?.addEventListener('click', async () => {
    const result = await openPurgeYearDialog(yearStat, { totalYears: years.length });
    if (!result) return;
    if (result.deleted?.tahun_dihapus) {
      location.hash = 'io';
    } else {
      await refresh();
    }
  });

  const runImportSource = async (section, source, datasets = null) => {
    let parsed = null;
    const targetYear = section.yearScoped ? year : null;

    try {
      const found = datasets ?? detectDatasets(await inspectWorkbook(source));
      const ownSheets = found.filter((item) => item.key === section.key);
      const other = ownSheets.length ? null : allSections.find((item) => item.key === found[0]?.key);
      if (other) {
        const switched = await confirmDialog({
          title: 'Jenis Tabel Berbeda',
          message: `Berkas ini berisi data ${other.title}, bukan ${section.title}. Lanjutkan impor sebagai ${other.title}?`,
          confirmText: `Impor sebagai ${other.title}`,
        });
        if (switched) await runImportSource(other, source, found);
        return;
      }

      parsed = await readWithQuestions((options) => readAuto(source, section, {
        maxRows: importMaxRows(),
        preferredYear: targetYear,
        fallbackFields: targetYear ? { tahun: String(targetYear) } : null,
        knownItems: section.items,
        ...options,
      }));
      if (!parsed) return;

      let rows = parsed.rows.map((item) => ({ ...section.mapRow(item), _row: item._row }));
      const total = rows.length;
      while (true) {
        const dryRunResult = await importData(section.key, rows, parsed.columns, targetYear, { dryRun: true });
        const decision = await showImportPreviewDialog({
          title: section.title,
          parsed: { ...parsed, rows },
          dryRunResult,
          schema: section.schema,
          targetYear,
          skippable: true,
          skippedRows: total - rows.length,
        });
        if (!decision) return;
        if (decision === true) break;
        const badRows = new Set(dryRunResult.errors.map((err) => Number(err.row)));
        rows = rows.filter((row) => !badRows.has(row._row));
      }

      const result = await importData(section.key, rows, parsed.columns, targetYear);
      invalidateYears();
      const tahunInfo = Array.isArray(result.tahun) && result.tahun.length ? ` (tahun ${result.tahun.join(', ')})` : '';
      const syncNote = result.synced_assets ? ` · ${result.synced_assets} data aset diperbarui otomatis` : '';
      const skipNote = rows.length < total ? ` · ${total - rows.length} baris bermasalah dilewati` : '';
      notify(
        `${result.processed} baris ${section.title} berhasil diimpor${tahunInfo}: ${result.baru ?? 0} baru, ${result.diperbarui ?? 0} diperbarui, ${result.tidak_berubah ?? 0} tidak berubah${skipNote}${syncNote}.`,
        'success',
      );
      await refresh();
    } catch (error) {
      await showImportErrorFallback(error, section.title, parsed, section.schema);
    }
  };

  $('#io-smart-file')?.addEventListener('change', async (event) => {
    const files = [...event.currentTarget.files];
    event.currentTarget.value = '';
    const tasks = [];
    for (const file of files) {
      try {
        const found = detectDatasets(await inspectWorkbook(file));
        if (!found.length) {
          notify(`"${file.name}" tidak dikenali sebagai data Ruas Jalan, Jembatan, atau Trotoar. Pastikan berkas memuat tabel data, atau impor lewat kartu yang sesuai.`, 'error', { duration: 8000 });
        }
        for (const key of new Set(found.map((item) => item.key))) tasks.push({ key, file, found });
      } catch (error) {
        notify(`"${file.name}": ${error.message}`, 'error', { duration: 7000 });
      }
    }
    tasks.sort((a, b) => DATASET_ORDER.indexOf(a.key) - DATASET_ORDER.indexOf(b.key));
    for (const { key, file, found } of tasks) {
      await runImportSource(allSections.find((section) => section.key === key), file, found);
    }
  });

  allSections.forEach((section) => {
    $(`[data-export="${section.key}"]`).addEventListener('click', () => {
      if (section.form) section.form.download(section.items);
      else downloadTableXlsx(section.exportName, section.title, section.columns, section.items);
    });
    $(`[data-template="${section.key}"]`).addEventListener('click', () => {
      if (section.form) section.form.download([], `template-${section.form.label.toLowerCase()}-${section.key}`);
      else downloadTableXlsx(`template-${section.key}`, section.title, section.columns, []);
    });
    if (!isAdmin() || (section.yearScoped && locked)) return;

    $(`[data-paste="${section.key}"]`).addEventListener('click', async () => {
      const text = await showPasteTableDialog({ title: section.title });
      if (text) await runImportSource(section, text);
    });

    $(`#${section.key}-file`).addEventListener('change', async (event) => {
      const input = event.currentTarget;
      const file = input.files[0];
      if (!file) return;
      try {
        await runImportSource(section, file);
      } finally {
        input.value = '';
      }
    });
  });
}
