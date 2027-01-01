import { $, esc } from '../../core/dom.js';
import { field, read, select } from '../../core/form.js';
import { page } from '../../core/layout.js';
import { formatApiError, notify } from '../../core/ui.js';
import { createPengguna, getPengguna, updatePengguna } from './pengguna.api.js';

const ROLES = [
  ['Admin', 'Admin'],
  ['Super Admin', 'Super Admin'],
];

const STATUSES = [
  ['1', 'Aktif'],
  ['0', 'Nonaktif'],
];

export async function penggunaFormView(id = null) {
  const isEdit = id !== null;
  let user = {
    username: '',
    full_name: '',
    role: 'Admin',
    is_active: true,
    must_change_password: true,
  };

  if (isEdit) {
    try {
      user = await getPengguna(id);
    } catch (error) {
      notify(formatApiError(error), 'error');
      location.hash = 'pengguna';
      return;
    }
  }

  page(
    'pengguna',
    isEdit ? `Ubah Pengguna: ${user.username}` : 'Tambah Pengguna Baru',
    isEdit ? 'Perbarui profil, role, atau status akun' : 'Buat akun Admin atau Super Admin baru',
    `
      <a href="#pengguna">&larr; Kembali ke daftar pengguna</a>
      <div class="card form-narrow" style="margin-top:12px">
        <h3>${isEdit ? 'Data Pengguna' : 'Akun Baru'}</h3>
        <form id="user-form" novalidate>
          <div class="g2">
            ${field('username', 'Username *', user.username, 'maxlength="50" autocomplete="off" placeholder="contoh: admin_kota"')}
            ${field('full_name', 'Nama Lengkap *', user.full_name, 'maxlength="100" placeholder="Nama lengkap pengguna"')}
          </div>
          <div class="g2" style="margin-top:12px">
            ${select('role', 'Role *', ROLES, user.role)}
            ${select('is_active', 'Status Akun *', STATUSES, user.is_active ? '1' : '0')}
          </div>
          ${!isEdit ? `
            <div style="margin-top:12px">
              <label for="password">Kata Sandi Awal * (minimal 12 karakter)</label>
              <div class="pw">
                <input id="password" type="password" autocomplete="new-password" placeholder="Minimal 12 karakter">
                <button type="button" class="w sh" id="toggle-pw">Tampilkan</button>
              </div>
            </div>
            <label class="check-row" style="margin-top:12px">
              <input type="checkbox" id="must_change_password" checked>
              <span>Wajib ganti kata sandi saat login pertama</span>
            </label>
          ` : '<p class="mut" style="margin-top:12px">Untuk mengganti kata sandi pengguna ini, gunakan tombol <b>Reset Sandi</b> pada halaman daftar pengguna.</p>'}
          <div class="err" id="form-err" style="text-align:left"></div>
          <div class="acts">
            <button type="submit" id="btn-save">${isEdit ? 'Simpan Perubahan' : 'Buat Pengguna'}</button>
            <a class="btn w" href="#pengguna">Batal</a>
          </div>
        </form>
      </div>`,
  );

  if (!isEdit) {
    $('#toggle-pw').addEventListener('click', (event) => {
      const input = $('#password');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      event.target.textContent = show ? 'Sembunyikan' : 'Tampilkan';
    });
  }

  $('#user-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errEl = $('#form-err');
    const saveBtn = $('#btn-save');
    errEl.textContent = '';

    const payload = {
      username: read('username'),
      full_name: read('full_name'),
      role: read('role'),
      is_active: read('is_active') === '1',
    };

    if (!isEdit) {
      payload.password = $('#password').value;
      payload.must_change_password = $('#must_change_password').checked;
      if (payload.password.length < 12) {
        errEl.textContent = 'Kata sandi minimal 12 karakter.';
        return;
      }
    }

    saveBtn.disabled = true;
    try {
      if (isEdit) {
        await updatePengguna(id, payload);
        notify(`Data akun ${payload.username} berhasil diperbarui.`, 'success');
      } else {
        await createPengguna(payload);
        notify(`Akun ${payload.username} berhasil dibuat.`, 'success');
      }
      location.hash = 'pengguna';
    } catch (error) {
      const msg = formatApiError(error);
      errEl.textContent = msg;
      notify(msg, 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });
}
