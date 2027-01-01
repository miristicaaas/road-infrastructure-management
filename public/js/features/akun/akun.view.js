import { $, esc } from '../../core/dom.js';
import { pill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { refresh } from '../../core/router.js';
import { currentUser, mustChangePassword, setCurrentUser } from '../../core/session.js';
import { formatApiError, formatDateTimeId, kv, notify } from '../../core/ui.js';
import { openAuditDetail } from '../audit/audit.view.js';
import { changeOwnPassword, listOwnActivity } from './akun.api.js';
import { muatDuaLangkah } from './duaLangkah.js';

const activityState = { aksi: '', hasil: '', page: 1, per_page: 15 };

const hasilPill = (hasil) => {
  if (hasil === 'berhasil') return pill('Berhasil', 'b');
  if (hasil === 'ditolak') return pill('Ditolak', 'r');
  if (hasil === 'gagal') return pill('Gagal', 'x');
  return pill(hasil || '—', 's');
};

export async function akunView() {
  const user = currentUser();
  const forced = mustChangePassword();
  let items = [];

  page(
    'akun',
    forced ? 'Wajib Ganti Kata Sandi' : 'Akun Saya',
    forced ? 'Perbarui kata sandi sementara Anda sebelum melanjutkan' : 'Profil akun, ganti kata sandi, dan aktivitas milik sendiri',
    `
      ${forced ? `
        <div class="card alert-banner">
          <b>Perhatian: Kata sandi Anda wajib diganti</b>
          <p>Kata sandi akun Anda baru saja direset atau memerlukan pembaruan. Buat kata sandi baru minimal 12 karakter sebelum mengakses menu lainnya.</p>
        </div>` : ''}
      <div class="g2">
        <div class="card">
          <h3>Profil Akun</h3>
          ${kv('Username', user.username)}
          ${kv('Nama Lengkap', user.full_name || '—')}
          ${kv('Role', user.role)}
        </div>
        <div class="card">
          <h3>Ganti Kata Sandi</h3>
          <form id="pw-form" novalidate>
            <div style="margin-bottom:12px">
              <label for="cur-pw">Kata Sandi Saat Ini *</label>
              <div class="pw">
                <input id="cur-pw" type="password" autocomplete="current-password" placeholder="Masukkan kata sandi saat ini">
                <button type="button" class="w sh" data-toggle="cur-pw">Tampilkan</button>
              </div>
            </div>
            <div style="margin-bottom:12px">
              <label for="new-pw">Kata Sandi Baru * (minimal 12 karakter)</label>
              <div class="pw">
                <input id="new-pw" type="password" autocomplete="new-password" placeholder="Minimal 12 karakter">
                <button type="button" class="w sh" data-toggle="new-pw">Tampilkan</button>
              </div>
            </div>
            <div style="margin-bottom:12px">
              <label for="cfm-pw">Konfirmasi Kata Sandi Baru *</label>
              <div class="pw">
                <input id="cfm-pw" type="password" autocomplete="new-password" placeholder="Ulangi kata sandi baru">
                <button type="button" class="w sh" data-toggle="cfm-pw">Tampilkan</button>
              </div>
            </div>
            <div class="err" id="pw-err" style="text-align:left"></div>
            <div class="acts" style="margin-bottom:0">
              <button type="submit" id="btn-pw-save">Simpan Kata Sandi Baru</button>
            </div>
          </form>
        </div>
      </div>
      ${!forced ? `
        <div class="card">
          <h3>Verifikasi Dua Langkah</h3>
          <div id="dua-langkah"><p class="mut">Memuat status...</p></div>
        </div>
        <div class="card">
          <div class="top" style="margin:0 0 12px">
            <h3 style="border:0;margin:0;padding:0">Aktivitas Saya</h3>
            <div class="inline-filters">
              <select id="my-aksi" aria-label="Filter aksi"><option value="">Semua aksi</option></select>
              <select id="my-hasil" aria-label="Filter hasil">
                <option value="">Semua hasil</option>
                <option value="berhasil" ${activityState.hasil === 'berhasil' ? 'selected' : ''}>Berhasil</option>
                <option value="gagal" ${activityState.hasil === 'gagal' ? 'selected' : ''}>Gagal</option>
                <option value="ditolak" ${activityState.hasil === 'ditolak' ? 'selected' : ''}>Ditolak</option>
              </select>
            </div>
          </div>
          <div id="my-activity"><p class="mut">Memuat aktivitas...</p></div>
        </div>` : ''}`,
  );

  document.querySelectorAll('button[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = $('#' + btn.dataset.toggle);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Sembunyikan' : 'Tampilkan';
    });
  });

  $('#pw-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errEl = $('#pw-err');
    const saveBtn = $('#btn-pw-save');
    errEl.textContent = '';

    const currentPassword = $('#cur-pw').value;
    const newPassword = $('#new-pw').value;
    const confirmPassword = $('#cfm-pw').value;

    if (!currentPassword) {
      errEl.textContent = 'Kata sandi saat ini wajib diisi.';
      return;
    }
    if (newPassword.length < 12) {
      errEl.textContent = 'Kata sandi baru minimal 12 karakter.';
      return;
    }
    if (newPassword !== confirmPassword) {
      errEl.textContent = 'Konfirmasi kata sandi baru tidak cocok.';
      return;
    }

    saveBtn.disabled = true;
    try {
      const res = await changeOwnPassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      if (res.user) setCurrentUser(res.user);
      notify('Kata sandi berhasil diperbarui. Sesi di perangkat lain telah dibatalkan.', 'success');
      if (forced) {
        location.hash = 'dashboard';
      } else {
        $('#pw-form').reset();
        await refresh();
      }
    } catch (error) {
      const msg = formatApiError(error);
      errEl.textContent = msg;
      notify(msg, 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });

  if (forced) return;
  muatDuaLangkah($('#dua-langkah'));

  const loadOwn = async () => {
    const box = $('#my-activity');
    if (!box) return;
    try {
      const res = await listOwnActivity(activityState);
      items = res.data ?? [];
      const p = res.pagination ?? { page: 1, total_pages: 1, total: items.length };
      activityState.page = p.page;

      const aksiSel = $('#my-aksi');
      if (aksiSel && res.filters?.aksi) {
        const opts = res.filters.aksi;
        aksiSel.innerHTML = '<option value="">Semua aksi</option>'
          + opts.map((a) => `<option value="${esc(a)}" ${a === activityState.aksi ? 'selected' : ''}>${esc(a)}</option>`).join('');
      }

      if (!items.length) {
        box.innerHTML = '<p class="mut">Belum ada catatan aktivitas yang cocok.</p>';
        return;
      }

      box.innerHTML = `
        <table>
          <tr><th>Waktu</th><th>Aksi</th><th>Entitas</th><th>Kunci</th><th>Hasil</th><th>IP</th><th>Detail</th></tr>
          ${items.map((item) => {
            const hasDiff = item.sebelum !== null || item.sesudah !== null;
            return `<tr>
              <td>${esc(formatDateTimeId(item.dibuat_pada))}</td>
              <td>${esc(item.aksi)}</td>
              <td>${esc(item.entitas)}</td>
              <td>${esc(item.kunci)}</td>
              <td>${hasilPill(item.hasil)}</td>
              <td>${esc(item.ip || '—')}</td>
              <td>${hasDiff ? `<button type="button" class="w sm" data-detail="${item.id}">Lihat</button>` : '<span class="mut">—</span>'}</td>
            </tr>`;
          }).join('')}
        </table>
        <div class="pager">
          <span class="mut">Halaman ${p.page} dari ${p.total_pages} · Total ${p.total} aktivitas</span>
          <div class="pager-controls">
            <button type="button" class="w sm" id="my-prev" ${p.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
            <button type="button" class="w sm" id="my-next" ${p.page >= p.total_pages ? 'disabled' : ''}>Berikutnya &rarr;</button>
          </div>
        </div>`;

      $('#my-prev')?.addEventListener('click', () => {
        if (activityState.page > 1) {
          activityState.page -= 1;
          loadOwn();
        }
      });
      $('#my-next')?.addEventListener('click', () => {
        if (activityState.page < p.total_pages) {
          activityState.page += 1;
          loadOwn();
        }
      });
    } catch (error) {
      const msg = formatApiError(error);
      box.innerHTML = `<p class="err">${esc(msg)}</p>`;
    }
  };

  $('#my-aksi').addEventListener('change', (e) => {
    activityState.aksi = e.target.value;
    activityState.page = 1;
    loadOwn();
  });
  $('#my-hasil').addEventListener('change', (e) => {
    activityState.hasil = e.target.value;
    activityState.page = 1;
    loadOwn();
  });
  $('#my-activity').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-detail]');
    if (!btn) return;
    const entry = items.find((i) => i.id === Number(btn.dataset.detail));
    if (entry) openAuditDetail(entry);
  });

  await loadOwn();
}
