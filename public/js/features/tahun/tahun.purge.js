import { esc } from '../../core/dom.js';
import { formatApiError, notify } from '../../core/ui.js';
import { invalidateYears } from '../../core/year.js';
import { purgeTahunData } from './tahun.api.js';

const MODULE_META = [
  { key: 'ruas', label: 'Ruas Jalan', countKey: 'ruas_count' },
  { key: 'jembatan', label: 'Jembatan', countKey: 'jembatan_count' },
  { key: 'trotoar', label: 'Trotoar', countKey: 'trotoar_count' },
  { key: 'riwayat', label: 'Kegiatan', countKey: 'riwayat_count' },
];

export function formatPurgeSummary(year, deleted = {}) {
  const parts = [];
  if (deleted.ruas) parts.push(`${deleted.ruas} ruas`);
  if (deleted.jembatan) parts.push(`${deleted.jembatan} jembatan`);
  if (deleted.trotoar) parts.push(`${deleted.trotoar} trotoar`);
  if (deleted.riwayat) parts.push(`${deleted.riwayat} kegiatan`);
  if (deleted.dokumen) parts.push(`${deleted.dokumen} dokumen trotoar`);
  const detail = parts.length ? ` (${parts.join(', ')})` : '';
  if (deleted.tahun_dihapus) {
    return `Tahun ${year} beserta seluruh datanya berhasil dihapus${detail}.`;
  }
  return parts.length
    ? `Data tahun ${year} berhasil dihapus${detail}. Tahun ${year} tetap terdaftar dan siap diimpor ulang.`
    : `Tidak ada baris data yang dihapus pada tahun ${year}.`;
}

/**
 * Membuka dialog konfirmasi aman untuk menghapus seluruh data (atau modul terpilih)
 * dalam 1 tahun inventaris. Mengembalikan hasil API jika berhasil, atau null bila dibatalkan.
 */
export function openPurgeYearDialog(row, { totalYears = 2 } = {}) {
  const year = Number(row.tahun);
  const dokCount = Number(row.dokumen_trotoar_count ?? 0);
  const canDeleteYear = totalYears > 1;
  const totalData = MODULE_META.reduce((s, m) => s + Number(row[m.countKey] ?? 0), 0);

  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ui-dialog ui-dialog-wide';
    dialog.innerHTML = `
      <div class="ui-dialog-head">
        <h3>Hapus Data Tahun ${year}</h3>
        <button type="button" class="ui-dialog-x" data-close aria-label="Tutup">&times;</button>
      </div>
      <div class="ui-dialog-body">
        <div class="alert-banner" style="padding:10px 12px;border-radius:6px;margin-bottom:12px;border-left-color:#c0392b;background:#fff5f5">
          <b style="color:#962d22">Perhatian — Penghapusan Permanen</b>
          <p>Data terpilih pada <b>Tahun ${year}</b> akan dihapus permanen. Data tahun lain tetap aman, dan data master ruas/jembatan otomatis disesuaikan kembali ke tahun terbaru yang tersisa.</p>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
          <label style="margin:0;font-weight:600">Pilih data pada Tahun ${year} yang akan dihapus:</label>
          <div style="display:flex;gap:6px">
            <button type="button" class="w sm" data-select-all>Pilih Semua</button>
            <button type="button" class="w sm" data-select-none>Kosongkan</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-bottom:12px">
          ${MODULE_META.map((m) => {
            const count = Number(row[m.countKey] ?? 0);
            const checked = count > 0 ? 'checked' : '';
            return `
              <label class="check-row" style="margin:0;padding:8px 10px;border:1px solid var(--line);border-radius:6px">
                <input type="checkbox" name="purge-mod" value="${m.key}" ${checked}>
                <span><b>${esc(m.label)}</b> <span class="mut">(${count} data)</span></span>
              </label>`;
          }).join('')}
        </div>

        ${dokCount > 0 ? `
          <label class="check-row" style="margin-bottom:10px">
            <input type="checkbox" id="purge-dok">
            <span>Hapus juga <b>${dokCount} dokumen lampiran</b> yang terhubung ke Trotoar tahun ${year}</span>
          </label>` : ''}

        <label class="check-row" style="margin-bottom:12px">
          <input type="checkbox" id="purge-del-year" ${canDeleteYear ? '' : 'disabled'} ${totalData === 0 && canDeleteYear ? 'checked' : ''}>
          <span>Sekalian hapus <b>Tahun ${year}</b> dari daftar Kelola Tahun${canDeleteYear ? ' (biarkan tidak dicentang bila ingin langsung impor ulang ke tahun ini)' : ' (tidak tersedia: minimal harus tersisa 1 tahun)'}</span>
        </label>

        <div>
          <label for="purge-confirm">Ketik angka <b>${year}</b> untuk mengonfirmasi penghapusan:</label>
          <input id="purge-confirm" type="text" inputmode="numeric" autocomplete="off" placeholder="Ketik ${year}">
        </div>
        <div class="err" id="purge-err" style="text-align:left;margin-top:8px"></div>
      </div>
      <div class="ui-dialog-foot">
        <button type="button" class="w" data-cancel>Batal</button>
        <button type="button" class="d" id="purge-submit" disabled>Hapus Data Tahun ${year}</button>
      </div>`;

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };

    const modBoxes = () => [...dialog.querySelectorAll('input[name="purge-mod"]')];
    const delYearBox = dialog.querySelector('#purge-del-year');
    const dokBox = dialog.querySelector('#purge-dok');
    const confirmInput = dialog.querySelector('#purge-confirm');
    const submitBtn = dialog.querySelector('#purge-submit');
    const errEl = dialog.querySelector('#purge-err');

    const syncButtonState = () => {
      const selected = modBoxes().filter((el) => el.checked).map((el) => el.value);
      const wantYear = Boolean(delYearBox?.checked);
      const typedOk = confirmInput.value.trim() === String(year);
      submitBtn.disabled = !(typedOk && (selected.length > 0 || wantYear));
    };

    dialog.querySelector('[data-select-all]').addEventListener('click', () => {
      modBoxes().forEach((el) => { el.checked = true; });
      syncButtonState();
    });
    dialog.querySelector('[data-select-none]').addEventListener('click', () => {
      modBoxes().forEach((el) => { el.checked = false; });
      syncButtonState();
    });

    delYearBox?.addEventListener('change', () => {
      if (delYearBox.checked) {
        // Otomatis centang semua modul yang punya data agar penghapusan tahun tidak ditolak.
        modBoxes().forEach((el) => {
          const meta = MODULE_META.find((m) => m.key === el.value);
          if (meta && Number(row[meta.countKey] ?? 0) > 0) el.checked = true;
        });
      }
      syncButtonState();
    });

    modBoxes().forEach((el) => el.addEventListener('change', syncButtonState));
    confirmInput.addEventListener('input', syncButtonState);

    dialog.querySelector('[data-close]').addEventListener('click', () => finish(null));
    dialog.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    });

    submitBtn.addEventListener('click', async () => {
      errEl.textContent = '';
      const modules = modBoxes().filter((el) => el.checked).map((el) => el.value);
      const hapusTahun = Boolean(delYearBox?.checked);
      const hapusDok = Boolean(dokBox?.checked);

      submitBtn.disabled = true;
      submitBtn.textContent = 'Menghapus...';
      try {
        const res = await purgeTahunData(year, {
          modules,
          confirm_tahun: year,
          hapus_tahun: hapusTahun,
          hapus_dokumen_terkait: hapusDok,
        });
        invalidateYears();
        notify(formatPurgeSummary(year, res?.deleted), 'success', { duration: 7000 });
        finish(res);
      } catch (error) {
        const msg = formatApiError(error);
        errEl.textContent = msg;
        notify(msg, 'error', { duration: 7000 });
        submitBtn.textContent = `Hapus Data Tahun ${year}`;
        syncButtonState();
      }
    });

    document.body.appendChild(dialog);
    dialog.showModal();
    syncButtonState();
    confirmInput.focus();
  });
}
