import { page } from '../../core/layout.js';
import { isSuperAdmin } from '../../core/session.js';
import { notify } from '../../core/ui.js';
import { penggunaFormView } from './pengguna.form.js';
import { penggunaView } from './pengguna.view.js';

function renderForbidden() {
  notify('Anda tidak memiliki akses ke halaman Pengguna.', 'error');
  page('dashboard', 'Akses Ditolak', '403 · Khusus Super Admin', `
    <div class="card">
      <h3>Akses Ditolak</h3>
      <p>Halaman manajemen pengguna hanya dapat diakses oleh <b>Super Admin</b>.</p>
      <div class="acts"><a class="btn" href="#dashboard">Kembali ke Dashboard</a></div>
    </div>`);
}

/** #pengguna | #pengguna/new | #pengguna/{id}/edit */
export async function penggunaPage([first, second]) {
  if (!isSuperAdmin()) {
    renderForbidden();
    return;
  }
  if (first === 'new') {
    return penggunaFormView(null);
  }
  if (first && second === 'edit') {
    return penggunaFormView(Number(first));
  }
  return penggunaView();
}
