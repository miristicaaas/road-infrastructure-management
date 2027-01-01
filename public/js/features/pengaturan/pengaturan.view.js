import { $, esc } from '../../core/dom.js';
import { field, read } from '../../core/form.js';
import { page } from '../../core/layout.js';
import { isSuperAdmin } from '../../core/session.js';
import { logoSrc, setInstansi } from '../../core/settings.js';
import { formatApiError, formatDateTimeId, notify } from '../../core/ui.js';
import { getPengaturan, updatePengaturan, uploadLogoInstansi } from './pengaturan.api.js';

export async function pengaturanView() {
  if (!isSuperAdmin()) {
    location.hash = 'dashboard';
    return;
  }

  const d = await getPengaturan();
  setInstansi(d);

  page('pengaturan', 'Pengaturan Instansi', 'Identitas instansi untuk antarmuka, halaman login, dan laporan cetak', `
    <div class="g2">
      <div class="card">
        <h3>Identitas Instansi</h3>
        <form id="inst-form" novalidate>
          ${field('nama_instansi', 'Nama Dinas (identitas utama) *', d.nama_instansi)}<br>
          <div class="g2">
            ${field('unit_kerja', 'Unit Kerja, mis. Bina Marga *', d.unit_kerja)}
            ${field('kota', 'Kabupaten / Kota, mis. Kota Contoh *', d.kota)}
          </div><br>
          ${field('tagline', 'Judul / Subjudul Sistem *', d.tagline)}<br>
          ${field('alamat', 'Alamat Instansi (opsional)', d.alamat)}<br>
          ${field('kontak', 'Kontak / Telepon / Email (opsional)', d.kontak)}<br>
          ${field('footer_laporan', 'Footer Laporan Cetak (opsional)', d.footer_laporan)}
          <div class="err" id="inst-err" style="text-align:left"></div>
          <p class="mut">Terakhir diperbarui: ${d.updated_at ? esc(formatDateTimeId(d.updated_at)) : 'Bawaan sistem'}</p>
          <div class="acts" style="margin-bottom:0">
            <button type="submit" id="inst-save">Simpan Pengaturan</button>
          </div>
        </form>
      </div>
      <div class="card">
        <h3>Logo Instansi</h3>
        <div style="display:flex;align-items:center;gap:16px;margin-bottom:16px">
          <img id="inst-logo-preview" src="${esc(logoSrc())}" alt="Logo instansi" style="width:72px;height:72px;object-fit:contain;border:1px solid var(--line);border-radius:8px;padding:6px;background:#fff">
          <p class="mut" style="margin:0">Digunakan di bilah samping, halaman login, dan kop laporan cetak. Format PNG atau JPG maksimal 2 MB.</p>
        </div>
        <label for="inst-logo-file">Unggah Logo Baru</label>
        <input id="inst-logo-file" type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg">
        <div class="acts">
          <button type="button" class="w" id="inst-logo-btn">Unggah Logo</button>
        </div>
      </div>
    </div>`);

  $('#inst-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('#inst-err').textContent = '';
    const btn = $('#inst-save');
    btn.disabled = true;
    try {
      const updated = await updatePengaturan({
        nama_instansi: read('nama_instansi'),
        unit_kerja: read('unit_kerja'),
        kota: read('kota'),
        tagline: read('tagline'),
        alamat: read('alamat'),
        kontak: read('kontak'),
        footer_laporan: read('footer_laporan'),
      });
      setInstansi(updated);
      notify('Pengaturan instansi berhasil disimpan.', 'success');
      await pengaturanView();
    } catch (error) {
      const msg = formatApiError(error);
      $('#inst-err').textContent = msg;
      notify(msg, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#inst-logo-btn').addEventListener('click', async () => {
    const file = $('#inst-logo-file').files[0];
    if (!file) {
      notify('Pilih berkas logo PNG atau JPG terlebih dahulu.', 'warning');
      return;
    }
    const btn = $('#inst-logo-btn');
    btn.disabled = true;
    try {
      const updated = await uploadLogoInstansi(file);
      setInstansi(updated);
      notify('Logo instansi berhasil diperbarui.', 'success');
      await pengaturanView();
    } catch (error) {
      notify(formatApiError(error), 'error');
    } finally {
      btn.disabled = false;
    }
  });
}
