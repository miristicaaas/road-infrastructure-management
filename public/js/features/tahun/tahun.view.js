import { $, esc } from '../../core/dom.js';
import { pill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { isAdmin, isSuperAdmin } from '../../core/session.js';
import { confirmDialog, formatApiError, formatDateTimeId, notify } from '../../core/ui.js';
import { getActiveYear, invalidateYears, loadYears, setActiveYear } from '../../core/year.js';
import { createTahun, lockPastTahun, setTahunLock } from './tahun.api.js';
import { openPurgeYearDialog } from './tahun.purge.js';

export async function tahunView() {
  const { years, stats, currentYear } = await loadYears(true);
  const active = getActiveYear();
  const nextSuggested = (years[0] ?? currentYear) + 1;
  const unlockedPast = stats.filter((row) => Number(row.tahun) < currentYear && !row.terkunci);

  const lockStatusCell = (row) => {
    if (row.terkunci) {
      const by = row.dikunci_oleh_username ? `oleh ${esc(row.dikunci_oleh_username)}` : '';
      const at = row.dikunci_pada ? formatDateTimeId(row.dikunci_pada) : '';
      const sub = [by, at].filter(Boolean).join(' · ');
      return `${pill('Terkunci', 'r')}${sub ? `<div class="mut" style="font-size:11.5px;margin-top:2px">${esc(sub)}</div>` : ''}`;
    }
    const isPast = Number(row.tahun) < currentYear;
    return `${pill('Terbuka', 'b')}${isPast ? '<div class="mut" style="font-size:11.5px;margin-top:2px">Tahun sudah lewat</div>' : ''}`;
  };

  page('tahun', 'Kelola Tahun Inventaris', 'Daftar tahun data jalan, jembatan, dan trotoar beserta pengaturan kunci tahun', `
    <div class="card">
      <div class="top" style="margin-top:0">
        <h3>Daftar Tahun Terdaftar (${stats.length})</h3>
        ${isSuperAdmin() && unlockedPast.length ? `
          <button type="button" class="w sm" id="ty-lock-past">Kunci Semua Tahun Lewat (${unlockedPast.length})</button>` : ''}
      </div>
      ${isSuperAdmin()
        ? `<p class="mut" style="margin-top:0">Super Admin dapat mengunci data tahun yang sudah lewat (&lt; ${currentYear}) atau tahun tertentu agar bersifat hanya baca, dan membukanya kembali kapan saja saat ingin mengubah data.</p>`
        : '<p class="mut" style="margin-top:0">Tahun berstatus <b>Terkunci</b> bersifat hanya baca dan hanya dapat dikunci atau dibuka kembali oleh Super Admin.</p>'}
      <table>
        <tr>
          <th>Tahun</th>
          <th>Status</th>
          <th class="num">Ruas Jalan</th>
          <th class="num">Jembatan</th>
          <th class="num">Trotoar</th>
          <th class="num">Kegiatan</th>
          <th>Keterangan</th>
          <th>Dibuat</th>
          <th>Aksi</th>
        </tr>
        ${stats.map((row) => `
          <tr>
            <td><b>${row.tahun}</b> ${row.tahun === active ? pill('Aktif', 'b') : ''}</td>
            <td>${lockStatusCell(row)}</td>
            <td class="num">${row.ruas_count > 0 ? row.ruas_count : '<span class="mut">Belum ada data</span>'}</td>
            <td class="num">${row.jembatan_count > 0 ? row.jembatan_count : '<span class="mut">Belum ada data</span>'}</td>
            <td class="num">${row.trotoar_count > 0 ? row.trotoar_count : '<span class="mut">Belum ada data</span>'}</td>
            <td class="num">${row.riwayat_count}</td>
            <td>${esc(row.keterangan || '—')}</td>
            <td>${row.created_at ? esc(formatDateTimeId(row.created_at)) : '<span class="mut">—</span>'}</td>
            <td class="act-cell">
              <button type="button" class="w sm" data-use-year="${row.tahun}">Dashboard</button>
              <a class="btn w sm" href="#ruas/${row.tahun}">Ruas</a>
              <a class="btn w sm" href="#jbt/${row.tahun}">Jembatan</a>
              ${isSuperAdmin() ? (row.terkunci
                ? `<button type="button" class="sm" data-toggle-lock="${row.tahun}" data-next-lock="0">Buka Kunci</button>`
                : `<button type="button" class="w sm" data-toggle-lock="${row.tahun}" data-next-lock="1">Kunci</button>`) : ''}
              ${isSuperAdmin() && !row.terkunci
                ? `<button type="button" class="d w sm" data-purge-year="${row.tahun}">Hapus Data</button>`
                : ''}
            </td>
          </tr>`).join('')}
      </table>
    </div>
    ${isAdmin() ? `
      <div class="card form-narrow">
        <h3>Tambah Tahun Inventaris Baru</h3>
        <p class="mut" style="margin-top:0">Tahun baru dibuat <b>kosong</b> secara bawaan. Menyalin data dari tahun sebelumnya hanya dilakukan atas pilihan eksplisit.</p>
        <form id="tahun-form" novalidate>
          <div class="g2">
            <div>
              <label for="ty-new">Tahun Baru *</label>
              <input id="ty-new" type="number" min="2000" max="2100" value="${nextSuggested}">
            </div>
            <div>
              <label for="ty-ket">Keterangan (opsional)</label>
              <input id="ty-ket" maxlength="200" placeholder="Mis. Inventarisasi semester II">
            </div>
          </div>
          <label class="check-row" style="margin-top:14px">
            <input type="checkbox" id="ty-enable-copy">
            <span>Salin data awal dari tahun sebelumnya (opsional)</span>
          </label>
          <div id="ty-copy-box" class="copy-warn-box" hidden>
            <div class="alert-banner" style="padding:10px 12px;border-radius:6px;margin-bottom:12px">
              <b>Peringatan Penyalinan Data</b>
              <p>Data yang disalin membawa nilai kondisi tahun sumber. Kondisi hasil salinan <b>wajib diperbarui</b> berdasarkan hasil survei lapangan tahun baru agar tidak menyesatkan laporan.</p>
            </div>
            <div class="g2">
              <div>
                <label for="ty-copy-from">Salin dari Tahun</label>
                <select id="ty-copy-from">
                  ${years.map((y) => `<option value="${y}">${y}</option>`).join('')}
                </select>
              </div>
              <div style="display:flex;flex-direction:column;justify-content:center;gap:8px;padding-top:14px">
                <label class="check-row"><input type="checkbox" id="ty-copy-ruas" checked><span>Salin data Ruas Jalan</span></label>
                <label class="check-row"><input type="checkbox" id="ty-copy-jbt" checked><span>Salin data Jembatan</span></label>
              </div>
            </div>
            <label class="check-row" style="margin-top:12px">
              <input type="checkbox" id="ty-confirm-copy">
              <span>Saya memahami bahwa kondisi hasil salinan harus diperbarui sesuai survei tahun baru.</span>
            </label>
          </div>
          <div class="err" id="ty-err" style="text-align:left"></div>
          <div class="acts" style="margin-bottom:0">
            <button type="submit" id="ty-submit">Tambah Tahun</button>
          </div>
        </form>
      </div>` : ''}`);

  document.querySelectorAll('button[data-use-year]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const y = Number(btn.dataset.useYear);
      setActiveYear(y);
      location.hash = `dashboard?tahun=${y}`;
    });
  });

  if (isSuperAdmin()) {
    $('#ty-lock-past')?.addEventListener('click', async () => {
      const listText = unlockedPast.map((r) => r.tahun).join(', ');
      const ok = await confirmDialog({
        title: 'Kunci Semua Tahun yang Sudah Lewat',
        message: `Kunci seluruh data untuk tahun ${listText}?`,
        detail: 'Data tahun terkunci menjadi hanya baca untuk semua pengguna (termasuk Admin). Super Admin dapat membuka kunci kapan saja bila perlu mengubah data.',
        confirmText: 'Ya, Kunci Semua',
      });
      if (!ok) return;
      try {
        const res = await lockPastTahun();
        invalidateYears();
        notify(
          res.count > 0
            ? `${res.count} tahun lewat (${res.locked_years.join(', ')}) berhasil dikunci.`
            : 'Tidak ada tahun lewat yang perlu dikunci.',
          'success',
        );
        await tahunView();
      } catch (error) {
        notify(formatApiError(error), 'error', { duration: 7000 });
      }
    });

    document.querySelectorAll('button[data-toggle-lock]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const y = Number(btn.dataset.toggleLock);
        const nextLock = btn.dataset.nextLock === '1';
        const isNotPastYet = nextLock && y >= currentYear;
        const ok = await confirmDialog({
          title: nextLock ? `Kunci Data Tahun ${y}` : `Buka Kunci Tahun ${y}`,
          message: nextLock
            ? `Kunci seluruh data (Ruas Jalan, Jembatan, Trotoar, dan Kegiatan) untuk tahun ${y}?`
            : `Buka kembali kunci data tahun ${y} agar dapat diubah?`,
          detail: nextLock
            ? (isNotPastYet
              ? `Catatan: Tahun ${y} belum lewat (tahun berjalan ${currentYear}). Data tetap bisa dikunci sekarang dan dibuka kembali oleh Super Admin kapan saja.`
              : 'Saat terkunci, seluruh perubahan, penghapusan, dan impor untuk tahun ini akan ditolak. Anda tetap dapat membukanya kembali kapan saja.')
            : 'Setelah selesai melakukan perubahan, Anda dapat mengunci kembali tahun ini di halaman Kelola Tahun.',
          confirmText: nextLock ? 'Ya, Kunci Tahun' : 'Ya, Buka Kunci',
        });
        if (!ok) return;
        btn.disabled = true;
        try {
          await setTahunLock(y, nextLock);
          invalidateYears();
          notify(
            nextLock
              ? `Data tahun ${y} berhasil dikunci (hanya baca).`
              : `Kunci data tahun ${y} berhasil dibuka. Data kini dapat diubah.`,
            'success',
          );
          await tahunView();
        } catch (error) {
          notify(formatApiError(error), 'error', { duration: 7000 });
          btn.disabled = false;
        }
      });
    });
  }

  if (!isAdmin()) return;

  document.querySelectorAll('button[data-purge-year]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const y = Number(btn.dataset.purgeYear);
      const row = stats.find((item) => Number(item.tahun) === y);
      if (!row) return;
      const result = await openPurgeYearDialog(row, { totalYears: stats.length });
      if (result) {
        await tahunView();
      }
    });
  });

  const enableCopy = $('#ty-enable-copy');
  const copyBox = $('#ty-copy-box');
  enableCopy.addEventListener('change', () => {
    copyBox.hidden = !enableCopy.checked;
  });

  $('#tahun-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errEl = $('#ty-err');
    const submitBtn = $('#ty-submit');
    errEl.textContent = '';

    const tahun = Number($('#ty-new').value);
    const keterangan = $('#ty-ket').value.trim();
    const wantCopy = enableCopy.checked;

    const payload = { tahun, keterangan };
    if (wantCopy) {
      payload.copy_from = Number($('#ty-copy-from').value);
      payload.copy_ruas = $('#ty-copy-ruas').checked;
      payload.copy_jembatan = $('#ty-copy-jbt').checked;
      payload.confirm_copy = $('#ty-confirm-copy').checked;

      if (!payload.copy_ruas && !payload.copy_jembatan) {
        errEl.textContent = 'Pilih minimal satu jenis data (Ruas Jalan atau Jembatan) yang akan disalin.';
        return;
      }
      if (!payload.confirm_copy) {
        errEl.textContent = 'Centang kotak konfirmasi peringatan penyalinan terlebih dahulu.';
        return;
      }

      const ok = await confirmDialog({
        title: `Salin Data ke Tahun ${tahun}`,
        message: `Buat tahun ${tahun} dan salin data dari tahun ${payload.copy_from}?`,
        detail: 'Seluruh kondisi hasil salinan wajib ditinjau dan diperbarui setelah survei lapangan.',
        confirmText: 'Ya, Buat & Salin',
      });
      if (!ok) return;
    }

    submitBtn.disabled = true;
    try {
      const created = await createTahun(payload);
      invalidateYears();
      setActiveYear(created.tahun);
      const copyMsg = created.copy_from
        ? ` (disalin dari ${created.copy_from}: ${created.copied_ruas} ruas, ${created.copied_jembatan} jembatan)`
        : ' (kosong)';
      notify(`Tahun inventaris ${created.tahun} berhasil ditambahkan${copyMsg}.`, 'success');
      await tahunView();
    } catch (error) {
      const msg = formatApiError(error);
      errEl.textContent = msg;
      notify(msg, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });
}
