import { $, esc } from '../../core/dom.js';
import { EKSTENSI_FOTO, siapkanFoto } from '../../core/foto.js';
import { formatApiError } from '../../core/ui.js';
import { uploadRiwayatFoto } from './riwayat.api.js';
import { LABEL_KATEGORI_FOTO } from './riwayat.model.js';

const PILIHAN_MODE = [
  ['sebelum_sesudah', 'Sertakan Sebelum & Sesudah', 'Foto dipisah menjadi sebelum dan sesudah, tampil berdampingan di PDF. Lampiran foto lain tetap bisa ditambahkan.'],
  ['lampiran', 'Lampiran Foto Saja', 'Untuk kegiatan tanpa perbandingan sebelum & sesudah. Semua foto tampil sebagai lampiran di PDF.'],
];

export const fotoEditorHtml = () => '<div id="foto-editor"></div>';

/**
 * Pengelola foto pada formulir kegiatan. Perubahan baru dikirim saat formulir disimpan:
 * payload() untuk foto yang sudah ada di server, lalu upload() untuk foto baru.
 */
export function mountFotoEditor({ mode: modeAwal, foto = [], onModeChange = () => {} }) {
  const root = $('#foto-editor');
  // Input berkas tidak ikut digambar ulang: foto yang dipilih selagi foto lain masih disiapkan tetap diterima.
  root.innerHTML = `${['sebelum', 'sesudah', 'lampiran'].map((k) => `<input id="foto-input-${k}" data-foto-input="${k}" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>`).join('')}<div></div>`;
  const isi = root.lastElementChild;
  let mode = modeAwal;
  let nomor = 0;
  let sedangDiproses = 0;
  let pesan = [];
  let items = foto.map((f) => ({ ...f, key: ++nomor, blob: null, hapus: false }));

  const kategoriAktif = () => (mode === 'lampiran' ? ['lampiran'] : ['sebelum', 'sesudah', 'lampiran']);
  const itemsDi = (kategori) => items.filter((f) => !f.hapus && (mode === 'lampiran' || f.kategori === kategori));

  const tileHtml = (f, i) => `
    <figure class="foto-tile" data-key="${f.key}">
      <div class="foto-tile-img">
        <img src="${esc(f.url)}" alt="Foto ${i + 1}" loading="lazy">
        ${f.blob ? '<span class="foto-tile-new">Baru</span>' : ''}
        <button type="button" class="foto-tile-del" data-foto-hapus title="Hapus foto" aria-label="Hapus foto ${i + 1}">&times;</button>
      </div>
      <input type="text" data-foto-ket maxlength="200" placeholder="Keterangan (opsional)" aria-label="Keterangan foto ${i + 1}" value="${esc(f.keterangan)}">
      ${mode === 'lampiran' ? '' : `
        <select data-foto-kat aria-label="Kelompok foto ${i + 1}">
          ${kategoriAktif().map((k) => `<option value="${k}" ${k === f.kategori ? 'selected' : ''}>${LABEL_KATEGORI_FOTO[k]}</option>`).join('')}
        </select>`}
    </figure>`;

  const bagianHtml = (kategori) => {
    const daftar = itemsDi(kategori);
    const judul = mode === 'lampiran' ? 'Lampiran Foto' : { sebelum: 'Foto Sebelum', sesudah: 'Foto Sesudah', lampiran: 'Lampiran Foto Lainnya (opsional)' }[kategori];
    return `
      <div class="foto-group ${kategori}" data-foto-drop="${kategori}">
        <div class="foto-group-head">
          <b>${judul}</b><span class="mut">${daftar.length} foto</span>
          <label class="btn w sm" for="foto-input-${kategori}">+ Tambah Foto</label>
        </div>
        ${daftar.length
          ? `<div class="foto-grid">${daftar.map(tileHtml).join('')}</div>`
          : '<div class="photo-placeholder">Belum ada foto. Klik <b>+ Tambah Foto</b> atau seret beberapa foto sekaligus ke sini.</div>'}
      </div>`;
  };

  const draw = () => {
    const dihapus = items.filter((f) => f.hapus).length;
    isi.innerHTML = `
      <div class="foto-mode" role="radiogroup" aria-label="Jenis dokumentasi foto">
        ${PILIHAN_MODE.map(([value, judul, ket]) => `
          <label class="foto-mode-opt">
            <input type="radio" name="mode-foto" value="${value}" ${mode === value ? 'checked' : ''}>
            <span><b>${esc(judul)}</b><small>${esc(ket)}</small></span>
          </label>`).join('')}
      </div>
      <p class="mut foto-hint">Jumlah foto tidak dibatasi dan boleh dipilih banyak sekaligus (JPG / PNG / WebP). Foto berukuran besar otomatis diperkecil.</p>
      ${sedangDiproses ? `<p class="mut" role="status">Menyiapkan ${sedangDiproses} foto...</p>` : ''}
      ${pesan.length ? `<div class="err-msg foto-err" role="alert">${pesan.map(esc).join('<br>')}</div>` : ''}
      <div class="foto-groups ${mode}">${kategoriAktif().map(bagianHtml).join('')}</div>
      ${dihapus ? `<p class="foto-undo">${dihapus} foto tersimpan akan dihapus saat formulir disimpan. <button type="button" class="w sm" data-foto-batal-hapus>Batalkan</button></p>` : ''}`;
  };

  const tambah = async (fileList, kategori) => {
    const files = [...fileList];
    if (!sedangDiproses) pesan = [];
    sedangDiproses += files.length;
    draw();
    // Satu per satu agar puluhan foto kamera tidak memenuhi memori ponsel.
    for (const file of files) {
      try {
        const { blob, url } = await siapkanFoto(file);
        items.push({ key: ++nomor, id: null, kategori, keterangan: '', url, blob, hapus: false });
      } catch (error) {
        pesan.push(`${file.name}: ${error.message}.`);
      }
      sedangDiproses -= 1;
    }
    draw();
  };

  const itemDari = (el) => items.find((f) => f.key === Number(el.closest('[data-key]')?.dataset.key));

  root.addEventListener('change', (event) => {
    const el = event.target;
    if (el.name === 'mode-foto') {
      mode = el.value;
      draw();
      root.querySelector('input[name="mode-foto"]:checked')?.focus();
      onModeChange(mode);
    } else if (el.matches('[data-foto-input]')) {
      tambah(el.files, el.dataset.fotoInput);
      el.value = '';
    } else if (el.matches('[data-foto-kat]')) {
      itemDari(el).kategori = el.value;
      draw();
    }
  });
  root.addEventListener('input', (event) => {
    if (event.target.matches('[data-foto-ket]')) itemDari(event.target).keterangan = event.target.value;
  });
  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-foto-hapus]')) {
      const item = itemDari(event.target);
      if (item.id) item.hapus = true;
      else items = items.filter((f) => f !== item);
      draw();
    } else if (event.target.closest('[data-foto-batal-hapus]')) {
      items.forEach((f) => { f.hapus = false; });
      draw();
    }
  });
  root.addEventListener('dragover', (event) => {
    if (event.target.closest('[data-foto-drop]')) event.preventDefault();
  });
  root.addEventListener('drop', (event) => {
    const zona = event.target.closest('[data-foto-drop]');
    if (!zona) return;
    event.preventDefault();
    if (event.dataTransfer.files.length) tambah(event.dataTransfer.files, zona.dataset.fotoDrop);
  });

  draw();

  return {
    mode: () => mode,
    sibuk: () => sedangDiproses > 0,
    payload: () => ({
      mode_foto: mode,
      foto: items.filter((f) => f.id && !f.hapus).map(({ id, kategori, keterangan }) => ({ id, kategori, keterangan })),
      hapus_foto: items.filter((f) => f.id && f.hapus).map((f) => f.id),
    }),
    /** Mengunggah foto baru satu per satu; yang gagal tetap di formulir untuk dicoba lagi. */
    async upload(riwayatId, onProgress) {
      items = items.filter((f) => !f.hapus);
      const baru = items.filter((f) => f.blob);
      pesan = [];
      for (const [i, item] of baru.entries()) {
        onProgress(i + 1, baru.length);
        try {
          const { data } = await uploadRiwayatFoto(riwayatId, {
            blob: item.blob,
            nama: `foto.${EKSTENSI_FOTO[item.blob.type]}`,
            kategori: item.kategori,
            keterangan: item.keterangan,
          });
          Object.assign(item, data, { blob: null });
        } catch (error) {
          pesan.push(`Foto ke-${i + 1} gagal diunggah: ${formatApiError(error)}`);
          if (error.status === 401) break;
        }
      }
      if (root.isConnected) draw();
      return items.filter((f) => f.blob).length;
    },
  };
}
