import { KECAMATAN, KONDISI } from '../../core/constants.js';
import { $ } from '../../core/dom.js';
import { field, read, readNumber, select, showErrors } from '../../core/form.js';
import { page } from '../../core/layout.js';
import { isAdmin } from '../../core/session.js';
import { notify } from '../../core/ui.js';
import { invalidateYears, isYearLocked, loadYears } from '../../core/year.js';
import { createTrotoar, updateTrotoar } from './trotoar.api.js';

export async function trotoarFormView({ year, items, existing = null }) {
  if (!isAdmin()) {
    alert('Hanya Admin yang dapat mengubah data.');
    location.hash = `trotoar/${year}`;
    return;
  }
  await loadYears();
  if (isYearLocked(year)) {
    notify(`Data tahun ${year} sedang dikunci oleh Super Admin. Buka kunci di Kelola Tahun terlebih dahulu.`, 'warning', { duration: 6000 });
    location.hash = existing ? `trotoar/${existing.tahun}/${existing.no}` : `trotoar/${year}`;
    return;
  }
  const nextNo = Math.max(0, ...items
    .filter((item) => Number(item.tahun) === year)
    .map((item) => Number(item.no))) + 1;
  const data = existing ?? {
    tahun: year, no: nextNo, jalan: '', kecamatan: KECAMATAN[0], kegiatan: '', panjang: '', lebar: '', kondisi: 0,
  };

  page('trotoar', existing ? 'Ubah Data Trotoar' : 'Tambah Data Trotoar', `Tahun ${data.tahun}`, `
    <div class="card"><div class="g2">
      ${field('tyear', 'Tahun', data.tahun, existing ? 'type=number readonly' : 'type=number min=2000 max=2100')}
      ${field('tno', 'No.', data.no, existing ? 'type=number readonly' : 'type=number min=1 max=65535')}
      ${field('jalan', 'Jalan', data.jalan)}
      ${select('kec', 'Kecamatan', KECAMATAN.map((name) => [name, name]), data.kecamatan)}
      ${field('kegiatan', 'Kegiatan', data.kegiatan)}
      ${select('kondisi', 'Status Kondisi (seperti Jalan)', KONDISI.map((label, i) => [String(i), `${i} - ${label}`]), String(data.kondisi ?? 0))}
      ${field('pjg', 'Panjang (m)', data.panjang ?? '', 'type=number step=any min=0')}
      ${field('lebar', 'Lebar', data.lebar ?? '')}
    </div></div>
    <button id="btn-save">Simpan</button> <a class="btn w" href="#trotoar/${data.tahun}">Batal</a>`);

  $('#btn-save').addEventListener('click', async () => {
    const payload = {
      tahun: readNumber('tyear'), no: readNumber('tno'), jalan: read('jalan'),
      kecamatan: read('kec'), kegiatan: read('kegiatan'),
      kondisi: Number(read('kondisi') || 0),
      panjang: readNumber('pjg'), lebar: read('lebar'),
    };
    try {
      if (existing) await updateTrotoar(Number(existing.tahun), Number(existing.no), payload);
      else await createTrotoar(payload);
      invalidateYears();
      notify('Data trotoar berhasil disimpan.', 'success');
      location.hash = `trotoar/${payload.tahun}`;
    } catch (error) {
      showErrors(error);
    }
  });
}
