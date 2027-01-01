import { $, esc } from '../../core/dom.js';
import { pill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { currentUser } from '../../core/session.js';
import { confirmDialog, formatApiError, formatDateTimeId, infoDialog, notify } from '../../core/ui.js';
import {
  deletePengguna,
  listPengguna,
  resetPasswordPengguna,
  updateStatusPengguna,
} from './pengguna.api.js';

const filters = { q: '', status: '', role: '' };

const rolePill = (role) => (role === 'Super Admin' ? pill(role, 's') : pill(role, 'b'));
const statusPill = (active) => (active ? pill('Aktif', 'b') : pill('Nonaktif', 'x'));

const rowHtml = (u, index, meId) => {
  const isSelf = u.id === meId;
  const badges = [
    isSelf ? '<span class="tag-inline">Anda</span>' : '',
    u.must_change_password ? '<span class="tag-inline tag-warn">Wajib ganti sandi</span>' : '',
  ].filter(Boolean).join(' ');

  return `<tr>
    <td class="n">${index + 1}</td>
    <td><b>${esc(u.username)}</b>${badges ? `<div class="sub-tags">${badges}</div>` : ''}</td>
    <td>${esc(u.full_name)}</td>
    <td>${rolePill(u.role)}</td>
    <td>${statusPill(u.is_active)}</td>
    <td>${u.last_login_at ? esc(formatDateTimeId(u.last_login_at)) : '<span class="mut">Belum pernah</span>'}</td>
    <td class="act-cell">
      <a class="btn w sm" href="#pengguna/${u.id}/edit">Ubah</a>
      <button type="button" class="w sm" data-action="status" data-id="${u.id}" data-active="${u.is_active ? '1' : '0'}" ${isSelf && u.is_active ? 'disabled title="Tidak dapat menonaktifkan akun sendiri"' : ''}>
        ${u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
      </button>
      <button type="button" class="w sm" data-action="reset" data-id="${u.id}">Reset Sandi</button>
      <button type="button" class="d sm" data-action="delete" data-id="${u.id}" ${isSelf ? 'disabled title="Tidak dapat menghapus akun sendiri"' : ''}>Hapus</button>
    </td>
  </tr>`;
};

export async function penggunaView() {
  const me = currentUser();
  let items = [];
  let timer = null;

  page('pengguna', 'Kelola Pengguna', 'Manajemen akun Super Admin dan Admin', `
    <div class="bar list-filter filter-users">
      <input id="uq" aria-label="Cari username atau nama lengkap" placeholder="Cari username atau nama lengkap" value="${esc(filters.q)}">
      <select id="us" aria-label="Filter status">
        <option value="" ${filters.status === '' ? 'selected' : ''}>Semua status</option>
        <option value="aktif" ${filters.status === 'aktif' ? 'selected' : ''}>Aktif</option>
        <option value="nonaktif" ${filters.status === 'nonaktif' ? 'selected' : ''}>Nonaktif</option>
      </select>
      <select id="ur" aria-label="Filter role">
        <option value="" ${filters.role === '' ? 'selected' : ''}>Semua role</option>
        <option value="Super Admin" ${filters.role === 'Super Admin' ? 'selected' : ''}>Super Admin</option>
        <option value="Admin" ${filters.role === 'Admin' ? 'selected' : ''}>Admin</option>
      </select>
      <a class="btn" href="#pengguna/new">+ Tambah Pengguna</a>
    </div>
    <div class="card" id="user-table"><p class="mut">Memuat daftar pengguna...</p></div>`);

  const load = async () => {
    const box = $('#user-table');
    if (!box) return;
    try {
      items = await listPengguna(filters);
      if (!items.length) {
        box.innerHTML = '<p class="mut">Tidak ada pengguna yang cocok dengan filter.</p>';
        return;
      }
      const activeCount = items.filter((u) => u.is_active).length;
      box.innerHTML = `
        <table>
          <tr>
            <th class="n">No.</th>
            <th>Username</th>
            <th>Nama Lengkap</th>
            <th>Role</th>
            <th>Status</th>
            <th>Login Terakhir</th>
            <th>Aksi</th>
          </tr>
          ${items.map((u, i) => rowHtml(u, i, me.id)).join('')}
        </table>
        <p class="mut">Menampilkan ${items.length} akun (${activeCount} aktif, ${items.length - activeCount} nonaktif).</p>`;
    } catch (error) {
      box.innerHTML = `<p class="err">${esc(formatApiError(error))}</p>`;
      notify(formatApiError(error), 'error');
    }
  };

  $('#uq').addEventListener('input', (event) => {
    filters.q = event.target.value;
    clearTimeout(timer);
    timer = setTimeout(load, 250);
  });
  $('#us').addEventListener('change', (event) => {
    filters.status = event.target.value;
    load();
  });
  $('#ur').addEventListener('change', (event) => {
    filters.role = event.target.value;
    load();
  });

  $('#user-table').addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;

    const id = Number(btn.dataset.id);
    const target = items.find((u) => u.id === id);
    if (!target) return;

    const action = btn.dataset.action;

    if (action === 'status') {
      const nextActive = !target.is_active;
      const ok = await confirmDialog({
        title: nextActive ? 'Aktifkan Pengguna' : 'Nonaktifkan Pengguna',
        message: `${nextActive ? 'Aktifkan' : 'Nonaktifkan'} akun "${target.username}" (${target.full_name})?`,
        detail: nextActive
          ? 'Pengguna akan kembali dapat masuk ke aplikasi.'
          : 'Pengguna tidak dapat masuk dan sesi aktifnya akan segera dibatalkan.',
        confirmText: nextActive ? 'Aktifkan' : 'Nonaktifkan',
        danger: !nextActive,
      });
      if (!ok) return;
      try {
        await updateStatusPengguna(id, nextActive);
        notify(`Akun ${target.username} berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`, 'success');
        await load();
      } catch (error) {
        notify(formatApiError(error), 'error');
      }
      return;
    }

    if (action === 'reset') {
      const ok = await confirmDialog({
        title: 'Reset Kata Sandi',
        message: `Buat kata sandi sementara baru untuk "${target.username}"?`,
        detail: 'Seluruh sesi lama akun ini akan langsung dibatalkan dan pengguna wajib mengganti kata sandi saat login berikutnya.',
        confirmText: 'Reset Kata Sandi',
        danger: true,
      });
      if (!ok) return;
      try {
        const res = await resetPasswordPengguna(id);
        await infoDialog({
          title: 'Kata Sandi Sementara Dibuat',
          contentHtml: `
            <p>Kata sandi untuk <b>${esc(target.username)}</b> berhasil direset. Catat dan sampaikan kata sandi sementara berikut karena <b>hanya ditampilkan satu kali</b>:</p>
            <div class="temp-pw-box">
              <code>${esc(res.temporary_password)}</code>
              <button type="button" class="w sm" data-copy="${esc(res.temporary_password)}">Salin</button>
            </div>
            <p class="mut">Sesi aktif akun tersebut telah dibatalkan. Pengguna akan diminta mengganti kata sandi saat login berikutnya.</p>`,
          closeText: 'Saya Sudah Mencatat',
        });
        notify(`Kata sandi ${target.username} berhasil direset.`, 'success');
        await load();
      } catch (error) {
        notify(formatApiError(error), 'error');
      }
      return;
    }

    if (action === 'delete') {
      const ok = await confirmDialog({
        title: 'Hapus Pengguna',
        message: `Hapus permanen akun "${target.username}" (${target.full_name})?`,
        detail: 'Tindakan ini tidak dapat dibatalkan. Catatan log aktivitas lama milik akun ini tetap tersimpan.',
        confirmText: 'Hapus Permanen',
        danger: true,
      });
      if (!ok) return;
      try {
        await deletePengguna(id);
        notify(`Akun ${target.username} berhasil dihapus.`, 'success');
        await load();
      } catch (error) {
        notify(formatApiError(error), 'error');
      }
    }
  });

  await load();
}
