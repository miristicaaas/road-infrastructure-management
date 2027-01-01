import { $ } from '../../core/dom.js';
import { field, read, select, showErrors } from '../../core/form.js';
import { ukuranBerkas } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { listJembatan } from '../jembatan/jembatan.api.js';
import { listRiwayat } from '../riwayat/riwayat.api.js';
import { listRuas } from '../ruas/ruas.api.js';
import { listTrotoar } from '../trotoar/trotoar.api.js';
import { createDokumen, getDokumen, listKategoriDokumen, updateDokumen } from './dokumen.api.js';

const MAX_BYTES = 15 * 1048576;
const KATEGORI_BARU = '__baru__';
const KATEGORI_MAKS = 60;

/** Halaman detail pemilik dokumen, langsung pada tab Dokumen & Foto. */
const detailHash = (objek, ref) => `${objek}/${objek === 'trotoar' ? String(ref).replace(':', '/') : ref}?tab=dokumen`;
const riwayatOptions = (items) => [['-', '— Tidak terkait —'],
  ...items.map((x) => [x.id, `${x.tahun} · ${x.jenis}${x.lokasi ? ` · ${x.lokasi}` : ''}`])];

/** Mengisi ulang pilihan riwayat sesuai objek yang dipilih. */
async function fillRiwayat(objek, ref, selected = '-') {
  const items = ref ? await listRiwayat({ objek, ref }) : [];
  $('#dr').innerHTML = riwayatOptions(items)
    .map(([value, text]) => `<option value="${value}" ${String(value) === String(selected) ? 'selected' : ''}>${text.replace(/</g, '&lt;')}</option>`)
    .join('');
}

async function save(id, objek) {
  const file = $('#fl').files[0];
  if (file && file.size > MAX_BYTES) return alert('Ukuran berkas maksimal 15 MB. Gunakan tautan untuk berkas yang lebih besar.');
  const ref = read('rr');
  const kategoriBaru = read('kat') === KATEGORI_BARU;
  if (kategoriBaru && !read('katbaru')) {
    alert('Isi nama kategori baru terlebih dahulu.');
    return $('#katbaru').focus();
  }
  const form = new FormData();
  Object.entries({
    objek, ref, riwayat_id: read('dr'), kategori: read(kategoriBaru ? 'katbaru' : 'kat'), judul: read('jdl'),
    nomor: read('nom'), tanggal: read('tgl'), keterangan: read('ket'), url: read('url'),
  }).forEach(([key, value]) => form.append(key, value));
  if (file) form.append('berkas', file);
  try {
    if (id) await updateDokumen(id, form); else await createDokumen(form);
    location.hash = detailHash(objek, ref);
  } catch (error) {
    showErrors(error);
  }
}

/** Dibuka dari #dok/new, #dok/new/{objek}/{ref}, atau #dok/edit/{id}. */
export async function dokumenFormView({ id = null, objek = 'ruas', ref = '' }) {
  const [ruas, jembatan, trotoar, kategori, existing] = await Promise.all([
    listRuas(), listJembatan(), listTrotoar(), listKategoriDokumen(), id ? getDokumen(id) : null,
  ]);
  const type = existing?.objek ?? objek;
  const target = existing?.ref ?? ref;
  const locked = Boolean(existing || ref);
  const d = existing ?? { kategori: kategori[0], judul: '', nomor: '', tanggal: '', keterangan: '', url: '' };
  const objectName = type === 'ruas' ? 'ruas jalan' : type === 'jbt' ? 'jembatan' : 'trotoar';
  const targets = type === 'ruas'
    ? ruas.map((r) => [r.id, `${r.nama} · ${r.kecamatan}`])
    : type === 'jbt'
      ? jembatan.map((j) => [j.no, `${j.nama} · ${j.ruas}`])
      : trotoar.map((t) => [`${t.tahun}:${t.no}`, `${t.tahun} · No. ${t.no} · ${t.jalan}`]);
  const lock = locked ? 'disabled' : '';
  const cancelHref = locked ? detailHash(type, target) : 'dok';

  page('dok', existing ? 'Ubah Dokumen' : 'Tambah Dokumen', 'Simpan kontrak dan dokumen pendukung kegiatan', `
    <div class="card"><h3>Dokumen Milik</h3><div class="g2">
      ${select('rt', 'Jenis objek', [['ruas', 'Ruas jalan'], ['jbt', 'Jembatan'], ['trotoar', 'Trotoar']], type, lock)}
      ${select('rr', `Nama ${objectName}`, [['', '— Pilih —'], ...targets], target, lock)}
    </div><br>${select('dr', 'Terkait kegiatan (opsional)', riwayatOptions([]), '-')}</div>
    <div class="card"><h3>Keterangan Dokumen</h3><div class="g2">
      <div>${select('kat', 'Kategori dokumen', [...kategori.map((k) => [k, k]), [KATEGORI_BARU, '+ Tambah kategori baru…']], d.kategori)}
        <div id="kat-baru" class="kat-baru" hidden>${field('katbaru', 'Nama kategori baru', '', `maxlength="${KATEGORI_MAKS}" placeholder="mis. Surat Hibah Tanah"`)}
          <p class="mut">Setelah dokumen disimpan, kategori ini muncul di daftar pilihan.</p></div></div>
      ${field('jdl', 'Judul dokumen', d.judul, 'placeholder="mis. Kontrak Rehabilitasi Jl. Merdeka"')}
    </div><br><div class="g4">
      ${field('nom', 'Nomor dokumen', d.nomor)}${field('tgl', 'Tanggal dokumen', d.tanggal ?? '', 'type=date')}
      <div style="grid-column:span 2">${field('ket', 'Keterangan', d.keterangan)}</div>
    </div></div>
    <div class="card"><h3>Berkas</h3><div class="g2">
      <div><label for="fl">Unggah berkas (maks. 15 MB)</label>
        <input type="file" id="fl" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.zip">
        ${existing?.punya_berkas ? `<p class="mut">Berkas saat ini: ${existing.file_nama.replace(/</g, '&lt;')} (${ukuranBerkas(existing.file_ukuran)}). Pilih berkas baru hanya jika ingin menggantinya.</p>` : ''}</div>
      ${field('url', 'Atau tautan dokumen (Google Drive / OneDrive)', d.url, 'placeholder="https://..."')}
    </div><p class="mut">Berkas unggahan tersimpan di server dan hanya dapat dibuka setelah login.</p></div>
    <button id="btn-save">Simpan</button> <a class="btn w" href="#${cancelHref}">Batal</a>`);

  const current = () => ({ objek: type, ref: read('rr') });
  await fillRiwayat(type, target, existing?.riwayat_id ?? '-');
  $('#rt').addEventListener('change', (event) => dokumenFormView({ objek: event.target.value }));
  $('#rr').addEventListener('change', () => fillRiwayat(current().objek, current().ref));
  $('#kat').addEventListener('change', (event) => {
    const baru = event.target.value === KATEGORI_BARU;
    $('#kat-baru').hidden = !baru;
    if (baru) $('#katbaru').focus();
  });
  $('#btn-save').addEventListener('click', () => save(id, type));
}
