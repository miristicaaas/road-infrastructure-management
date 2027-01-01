import { esc } from './dom.js';
import { columnIndex } from './xlsx/table.js';
import { readZip } from './xlsx/zip.js';

const MAKS_BARIS = 500;
const MAKS_KOLOM = 60;

const ekstensi = (nama) => String(nama ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
const JENIS = { pdf: 'pdf', jpg: 'gambar', jpeg: 'gambar', png: 'gambar', webp: 'gambar', docx: 'word', xlsx: 'excel' };

/** Hanya jenis ini yang dapat ditampilkan peramban; .doc, .xls, dan .zip harus diunduh. */
export const bisaDibuka = (nama) => ekstensi(nama) in JENIS;

const xml = (teks) => {
  const dokumen = new DOMParser().parseFromString(teks ?? '', 'application/xml');
  if (dokumen.querySelector('parsererror')) throw new Error('Isi berkas tidak dapat dibaca.');
  return dokumen;
};
const semua = (node, nama) => [...node.getElementsByTagNameNS('*', nama)];
const anak = (node, nama) => [...(node?.children ?? [])].filter((child) => child.localName === nama);
const atribut = (node, nama) => [...(node?.attributes ?? [])].find((attr) => attr.localName === nama)?.value ?? '';

const bacaZip = (buffer) => readZip(buffer).catch(() => { throw new Error('Berkas rusak atau isinya tidak sesuai jenisnya.'); });

/* ===== Word (.docx) ===== */

const teksWord = (node) => [...node.children].map((child) => {
  switch (child.localName) {
    case 't': return esc(child.textContent);
    case 'tab': return ' &emsp;';
    case 'br': case 'cr': return '<br>';
    case 'pPr': case 'rPr': case 'delText': case 'instrText': case 'del': case 'Fallback': return '';
    case 'r': {
      const tebal = anak(anak(child, 'rPr')[0], 'b')[0];
      const isi = teksWord(child);
      return isi && tebal && !['0', 'false'].includes(atribut(tebal, 'val')) ? `<b>${isi}</b>` : isi;
    }
    default: return teksWord(child);
  }
}).join('');

const blokWord = (node) => [...node.children].map((child) => {
  if (child.localName === 'p') {
    const isi = teksWord(child);
    if (!isi.trim()) return '';
    const properti = anak(child, 'pPr')[0];
    const gaya = atribut(anak(properti, 'pStyle')[0], 'val');
    if (/^(?:title|heading|judul)/i.test(gaya)) return `<h4>${isi}</h4>`;
    return `<p>${anak(properti, 'numPr').length || /^list/i.test(gaya) ? '&bull; ' : ''}${isi}</p>`;
  }
  if (child.localName === 'tbl') {
    const baris = anak(child, 'tr').map((tr) => `<tr>${anak(tr, 'tc').map((tc) => {
      const lebar = Number(atribut(anak(anak(tc, 'tcPr')[0], 'gridSpan')[0], 'val')) || 1;
      return `<td${lebar > 1 ? ` colspan="${lebar}"` : ''}>${blokWord(tc)}</td>`;
    }).join('')}</tr>`);
    return `<div class="berkas-tabel"><table>${baris.join('')}</table></div>`;
  }
  return ['sdt', 'sdtContent'].includes(child.localName) ? blokWord(child) : '';
}).join('');

async function isiWord(buffer) {
  const baca = await bacaZip(buffer);
  const dokumen = await baca('word/document.xml');
  const badan = dokumen && semua(xml(dokumen), 'body')[0];
  if (!badan) throw new Error('Isi dokumen Word tidak ditemukan.');
  return `<div class="berkas-kertas">${blokWord(badan) || '<p class="mut">Dokumen ini tidak memuat teks.</p>'}</div>
    <p class="mut">Hanya teks dan tabel yang ditampilkan. Unduh berkas untuk melihat gambar dan tata letak aslinya.</p>`;
}

/* ===== Excel (.xlsx) ===== */

const FORMAT_TANGGAL = new Set([14, 15, 16, 17, 22]);
const FORMAT_PERSEN = new Set([9, 10]);

/** Jenis tampilan tiap gaya sel: 'tanggal', 'persen', atau null. */
function jenisGaya(teks) {
  if (!teks) return [];
  const gaya = xml(teks);
  const kode = new Map(semua(gaya, 'numFmt').map((f) => [Number(atribut(f, 'numFmtId')), atribut(f, 'formatCode')]));
  return anak(semua(gaya, 'cellXfs')[0], 'xf').map((xf) => {
    const id = Number(atribut(xf, 'numFmtId'));
    const format = (kode.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    if (FORMAT_TANGGAL.has(id) || /[dy]/i.test(format)) return 'tanggal';
    return FORMAT_PERSEN.has(id) || format.includes('%') ? 'persen' : null;
  });
}

const angka = (nilai) => nilai.toLocaleString('id-ID', { maximumFractionDigits: 6, useGrouping: false });

function nilaiSel(sel, bersama, gaya) {
  const tipe = atribut(sel, 't');
  if (tipe === 'inlineStr') return semua(sel, 't').map((t) => t.textContent).join('');
  const isi = anak(sel, 'v')[0]?.textContent ?? '';
  if (tipe === 's') return bersama[Number(isi)] ?? '';
  if (tipe === 'b') return isi === '1' ? 'YA' : 'TIDAK';
  if ((tipe && tipe !== 'n') || isi === '' || !Number.isFinite(Number(isi))) return isi;
  const nilai = Number(isi);
  const jenis = gaya[Number(atribut(sel, 's'))];
  if (jenis === 'tanggal' && nilai >= 1) {
    return new Date(Math.round((nilai - 25569) * 86400000)).toLocaleDateString('id-ID', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  return jenis === 'persen' ? `${angka(nilai * 100)}%` : angka(nilai);
}

/** Sel gabungan: atribut sel kiri-atas, dan daftar sel lain yang tertutup olehnya. */
function selGabungan(lembar, nomorTampil) {
  const atributSel = new Map();
  const tertutup = new Set();
  for (const gabung of semua(lembar, 'mergeCell')) {
    const [awal, akhir = awal] = atribut(gabung, 'ref').split(':');
    const [k1, k2] = [columnIndex(awal), Math.min(columnIndex(akhir), MAKS_KOLOM - 1)];
    const [b1, b2] = [awal, akhir].map((ref) => Number(ref.replace(/\D/g, '')));
    const baris = nomorTampil.filter((nomor) => nomor >= b1 && nomor <= b2);
    if (k1 < 0 || k2 < k1 || baris[0] !== b1) continue;
    baris.forEach((nomor) => { for (let k = k1; k <= k2; k++) tertutup.add(`${nomor}:${k}`); });
    tertutup.delete(`${b1}:${k1}`);
    atributSel.set(`${b1}:${k1}`, ` colspan="${k2 - k1 + 1}" rowspan="${baris.length}"`);
  }
  return { atributSel, tertutup };
}

function tabelLembar(teks, bersama, gaya) {
  const lembar = xml(teks);
  const baris = semua(lembar, 'row').map((row, i) => {
    const sel = [];
    for (const c of anak(row, 'c')) {
      const kolom = columnIndex(atribut(c, 'r'));
      if (kolom >= 0 && kolom < MAKS_KOLOM) sel[kolom] = nilaiSel(c, bersama, gaya);
    }
    return { nomor: Number(atribut(row, 'r')) || i + 1, sel };
  }).filter(({ sel }) => sel.some((nilai) => String(nilai ?? '').trim()));
  if (!baris.length) return '<p class="mut">Lembar ini kosong atau hanya berisi grafik.</p>';
  const lebar = Math.max(...baris.map(({ sel }) => sel.length));
  const tampil = baris.slice(0, MAKS_BARIS);
  const { atributSel, tertutup } = selGabungan(lembar, tampil.map(({ nomor }) => nomor));
  return `<div class="berkas-tabel"><table>${tampil.map(({ nomor, sel }) => `<tr><th>${esc(nomor)}</th>${
    Array.from({ length: lebar }, (_, k) => (tertutup.has(`${nomor}:${k}`) ? '' : `<td${atributSel.get(`${nomor}:${k}`) ?? ''}>${esc(sel[k] ?? '')}</td>`)).join('')}</tr>`).join('')}</table></div>
    ${baris.length > tampil.length ? `<p class="mut">Menampilkan ${tampil.length} dari ${baris.length} baris. Unduh berkas untuk melihat semuanya.</p>` : ''}`;
}

async function isiExcel(buffer, wadah) {
  const baca = await bacaZip(buffer);
  const buku = await baca('xl/workbook.xml');
  const relasi = await baca('xl/_rels/workbook.xml.rels');
  if (!buku || !relasi) throw new Error('Isi berkas Excel tidak ditemukan.');
  const tujuan = new Map(semua(xml(relasi), 'Relationship').map((r) => [atribut(r, 'Id'), atribut(r, 'Target')]));
  const lembar = semua(xml(buku), 'sheet')
    .filter((s) => !atribut(s, 'state').toLowerCase().includes('hidden'))
    .map((s) => ({ nama: atribut(s, 'name'), jalur: tujuan.get(atribut(s, 'id')) ?? '' }));
  if (!lembar.length) throw new Error('Berkas Excel ini tidak memiliki lembar yang terlihat.');
  const teksBersama = await baca('xl/sharedStrings.xml');
  const bersama = teksBersama ? semua(xml(teksBersama), 'si')
    .map((si) => semua(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')) : [];
  const gaya = jenisGaya(await baca('xl/styles.xml'));

  wadah.innerHTML = `
    ${lembar.length > 1 ? `<label class="berkas-lembar">Lembar <select>${lembar.map(({ nama }, i) => `<option value="${i}">${esc(nama)}</option>`).join('')}</select></label>` : ''}
    <div data-lembar></div>`;
  const isi = wadah.querySelector('[data-lembar]');
  const tampilkan = async (i) => {
    const { jalur } = lembar[i];
    const teks = await baca(jalur.startsWith('/') ? jalur.slice(1) : `xl/${jalur}`);
    isi.innerHTML = teks ? tabelLembar(teks, bersama, gaya) : '<p class="mut">Lembar ini tidak dapat ditampilkan.</p>';
  };
  wadah.querySelector('select')?.addEventListener('change', (event) => tampilkan(Number(event.target.value)).catch((error) => galat(isi, error)));
  await tampilkan(0);
}

const galat = (wadah, error) => {
  wadah.innerHTML = `<p class="err">${esc(error.message)} Gunakan tombol <b>Unduh</b> untuk membuka berkasnya.</p>`;
};

/** Menampilkan isi berkas di dalam aplikasi tanpa mengunduhnya. */
export function bukaBerkas({ url, unduhUrl, nama }) {
  const jenis = JENIS[ekstensi(nama)];
  const dialog = document.createElement('dialog');
  dialog.className = 'ui-dialog ui-dialog-berkas';
  dialog.innerHTML = `
    <div class="ui-dialog-head"><h3>${esc(nama)}</h3>
      <button type="button" class="ui-dialog-x" data-close aria-label="Tutup">&times;</button></div>
    <div class="ui-dialog-body" data-isi><p class="mut">Memuat berkas…</p></div>
    <div class="ui-dialog-foot">
      ${jenis === 'pdf' || jenis === 'gambar' ? `<a class="btn w" href="${esc(url)}" target="_blank" rel="noopener">Buka di tab baru</a>` : ''}
      <a class="btn w" href="${esc(unduhUrl)}">Unduh</a>
      <button type="button" data-close>Tutup</button>
    </div>`;
  const tutup = () => { dialog.close(); dialog.remove(); };
  dialog.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', tutup));
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); tutup(); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) tutup(); });
  document.body.appendChild(dialog);
  dialog.showModal();

  const wadah = dialog.querySelector('[data-isi]');
  if (jenis === 'pdf') {
    wadah.innerHTML = `<iframe class="doc-preview-frame" src="${esc(url)}" title="${esc(nama)}"></iframe>`;
  } else if (jenis === 'gambar') {
    wadah.innerHTML = `<div class="doc-preview-img-wrap"><img class="doc-preview-img" src="${esc(url)}" alt="${esc(nama)}"></div>`;
    wadah.querySelector('img').addEventListener('error', () => galat(wadah, new Error('Foto tidak dapat dimuat.')));
  } else {
    (async () => {
      const respons = await fetch(url, { credentials: 'same-origin' });
      if (!respons.ok) throw new Error(respons.status === 404 ? 'Berkas tidak ditemukan di server.' : 'Berkas gagal dimuat.');
      const buffer = await respons.arrayBuffer();
      if (jenis === 'word') wadah.innerHTML = await isiWord(buffer);
      else await isiExcel(buffer, wadah);
    })().catch((error) => galat(wadah, error));
  }
}
