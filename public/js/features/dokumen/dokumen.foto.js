import { esc } from '../../core/dom.js';
import { EKSTENSI_FOTO, siapkanFoto } from '../../core/foto.js';
import { refresh } from '../../core/router.js';
import { isAdmin } from '../../core/session.js';
import { formatApiError, notify } from '../../core/ui.js';
import { berkasUrl, createDokumen } from './dokumen.api.js';
import { KATEGORI_FOTO, tanggalDokumen } from './dokumen.model.js';

const JUDUL_MAKS = 200;

/** Foto disimpan sebagai dokumen gambar berkategori "Foto Dokumentasi", satu baris per foto. */
export const isFotoDokumen = (d) => Boolean(d.punya_berkas && d.kategori === KATEGORI_FOTO && String(d.file_tipe ?? '').startsWith('image/'));

/** Tanggal terbaru dulu; foto bertanggal sama mengikuti urutan saat dipilih. */
const urutkanFoto = (items) => [...items].sort((a, b) => String(b.tanggal ?? '').localeCompare(String(a.tanggal ?? '')) || a.id - b.id);

const hariIni = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const namaTanpaEkstensi = (nama) => nama.replace(/\.[^.]+$/, '').trim() || 'Foto';

const tileTersimpan = (d) => `
  <figure class="foto-tile">
    <a class="foto-tile-img" href="#" data-buka-dokumen="${d.id}" data-nama="${esc(d.file_nama)}" title="Lihat foto">
      <img src="${esc(berkasUrl(d.id))}" alt="${esc(d.judul)}" loading="lazy">
    </a>
    <figcaption><b>${esc(d.judul)}</b>
      ${d.tanggal ? `<span class="mut">${tanggalDokumen(d)}</span>` : ''}
      ${d.riwayat_label ? `<span class="mut">${esc(d.riwayat_label)}</span>` : ''}
      <span class="foto-tile-aksi no-print"><a href="${esc(berkasUrl(d.id, true))}">Unduh</a>${isAdmin() ? `
        <a href="#dok/edit/${d.id}">Ubah</a>
        <a href="#" data-delete-dokumen="${d.id}" data-judul="${esc(d.judul)}">Hapus</a>` : ''}</span>
    </figcaption>
  </figure>`;

/** Kartu galeri foto pada halaman detail; foto dapat ditambah banyak sekaligus tanpa formulir dokumen. */
export const fotoCard = (objek, ref, items, bolehTambah) => `
  <div class="card" data-foto-card data-objek="${esc(objek)}" data-ref="${esc(ref)}">
    <div class="top"><h3>Foto (${items.length})</h3>
      ${bolehTambah ? `<button type="button" class="no-print" data-foto-pilih>+ Tambah Foto</button>
        <input type="file" data-foto-input accept="image/jpeg,image/png,image/webp" multiple hidden>` : ''}</div>
    ${bolehTambah ? '<div class="foto-baru no-print" data-foto-baru hidden></div>' : ''}
    ${items.length
      ? `<div class="foto-grid foto-grid-lebar">${urutkanFoto(items).map(tileTersimpan).join('')}</div>`
      : `<p class="mut" data-foto-kosong>Belum ada foto.${bolehTambah ? ' Klik <b>+ Tambah Foto</b> atau seret beberapa foto sekaligus ke sini.' : ''}</p>`}
  </div>`;

export function bindFotoCard() {
  const card = document.querySelector('[data-foto-card]');
  const input = card?.querySelector('[data-foto-input]');
  if (!input) return;
  const tombolPilih = card.querySelector('[data-foto-pilih]');
  const panel = card.querySelector('[data-foto-baru]');
  const { objek, ref } = card.dataset;
  let items = [];
  let nomor = 0;
  let pesan = [];
  let tanggal = hariIni();
  let sedangDiproses = 0;
  let mengunggah = false;
  let tersimpan = 0;

  const draw = () => {
    tombolPilih.disabled = mengunggah;
    panel.hidden = !items.length && !sedangDiproses && !pesan.length;
    const kosong = card.querySelector('[data-foto-kosong]');
    if (kosong) kosong.hidden = !panel.hidden;
    if (panel.hidden) { panel.innerHTML = ''; return; }
    const kunci = mengunggah ? 'disabled' : '';
    panel.innerHTML = `
      <div class="foto-group lampiran">
        <div class="foto-group-head"><b>Foto baru</b><span class="mut">${items.length} foto belum disimpan</span></div>
        ${sedangDiproses ? `<p class="mut" role="status">Menyiapkan ${sedangDiproses} foto...</p>` : ''}
        ${pesan.length ? `<div class="err-msg foto-err" role="alert">${pesan.map(esc).join('<br>')}</div>` : ''}
        ${items.length ? `<div class="foto-grid foto-grid-lebar">${items.map((f, i) => `
          <figure class="foto-tile" data-key="${f.key}">
            <div class="foto-tile-img"><img src="${esc(f.url)}" alt="Foto baru ${i + 1}">
              <button type="button" class="foto-tile-del" data-foto-batal ${kunci} title="Batalkan foto" aria-label="Batalkan foto ${i + 1}">&times;</button></div>
            <input type="text" data-foto-ket maxlength="${JUDUL_MAKS}" placeholder="Keterangan (opsional)" aria-label="Keterangan foto ${i + 1}" value="${esc(f.keterangan)}" ${kunci}>
          </figure>`).join('')}</div>` : ''}
        <div class="foto-baru-aksi">
          <label>Tanggal foto <input type="date" data-foto-tanggal value="${esc(tanggal)}" ${kunci}></label>
          <button type="button" data-foto-simpan ${mengunggah || sedangDiproses || !items.length ? 'disabled' : ''}>Simpan ${items.length} Foto</button>
          <button type="button" class="w" data-foto-tutup ${kunci}>Batal</button>
        </div>
      </div>`;
  };

  const tambah = async (fileList) => {
    const files = [...fileList];
    if (!files.length || mengunggah) return;
    if (!sedangDiproses) pesan = [];
    sedangDiproses += files.length;
    draw();
    // Satu per satu agar puluhan foto kamera tidak memenuhi memori ponsel.
    for (const file of files) {
      try {
        const { blob, url } = await siapkanFoto(file);
        items.push({ key: ++nomor, nama: namaTanpaEkstensi(file.name), keterangan: '', blob, url });
      } catch (error) {
        pesan.push(`${file.name}: ${error.message}.`);
      }
      sedangDiproses -= 1;
    }
    draw();
  };

  const kirim = (item) => {
    const form = new FormData();
    Object.entries({ objek, ref, kategori: KATEGORI_FOTO, tanggal, judul: (item.keterangan.trim() || item.nama).slice(0, JUDUL_MAKS) })
      .forEach(([key, value]) => form.append(key, value));
    form.append('berkas', item.blob, `${item.nama.slice(0, 180)}.${EKSTENSI_FOTO[item.blob.type]}`);
    return createDokumen(form);
  };

  const simpan = async () => {
    const antrean = [...items];
    pesan = [];
    mengunggah = true;
    draw();
    for (const [i, item] of antrean.entries()) {
      const tombol = panel.querySelector('[data-foto-simpan]');
      if (tombol) tombol.textContent = `Mengunggah foto ${i + 1} dari ${antrean.length}...`;
      try {
        await kirim(item);
        items = items.filter((f) => f !== item);
        tersimpan += 1;
      } catch (error) {
        pesan.push(`${item.nama}: ${formatApiError(error)}`);
        if (error.status === 401) break;
      }
    }
    mengunggah = false;
    if (items.length) {
      notify(`${items.length} foto gagal diunggah. Klik Simpan untuk mencoba lagi.`, 'error', { duration: 9000 });
      if (card.isConnected) draw();
      return;
    }
    notify(`${tersimpan} foto berhasil disimpan.`, 'success');
    if (card.isConnected) await refresh();
  };

  const itemDari = (el) => items.find((f) => f.key === Number(el.closest('[data-key]').dataset.key));

  tombolPilih.addEventListener('click', () => input.click());
  input.addEventListener('change', () => { tambah(input.files); input.value = ''; });
  panel.addEventListener('input', (event) => {
    if (event.target.matches('[data-foto-ket]')) itemDari(event.target).keterangan = event.target.value;
    if (event.target.matches('[data-foto-tanggal]')) tanggal = event.target.value;
  });
  panel.addEventListener('click', async (event) => {
    if (event.target.closest('[data-foto-batal]')) {
      const item = itemDari(event.target);
      items = items.filter((f) => f !== item);
      draw();
    } else if (event.target.closest('[data-foto-simpan]')) {
      await simpan();
    } else if (event.target.closest('[data-foto-tutup]')) {
      items = [];
      pesan = [];
      draw();
      // Sebagian foto sudah tersimpan sebelum dibatalkan: tampilkan di galeri.
      if (tersimpan) await refresh();
    }
  });
  card.addEventListener('dragover', (event) => event.preventDefault());
  card.addEventListener('drop', (event) => {
    event.preventDefault();
    tambah(event.dataTransfer.files);
  });
}
