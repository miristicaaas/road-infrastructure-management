import { KECAMATAN, KODE_KONDISI_JEMBATAN, KOMPONEN } from '../../core/constants.js';
import { $ } from '../../core/dom.js';
import { bindGeolocation, field, read, readNumber, select, showErrors } from '../../core/form.js';
import { page } from '../../core/layout.js';
import { resolveMapUrl } from '../../core/maps.js';
import { notify } from '../../core/ui.js';
import { dalamWilayah, WILAYAH } from '../../core/wilayah.js';
import { getActiveYear, isYearLocked, loadYears } from '../../core/year.js';
import { listRuas } from '../ruas/ruas.api.js';
import { createJembatan, getJembatan, updateJembatan } from './jembatan.api.js';
import { jenisJembatan } from './jembatan.model.js';

const emptyJembatan = () => ({
  no: `${WILAYAH.kode}.`, nama: '', ruas_id: null, kecamatan: KECAMATAN[0], panjang: 0, lebar: 0, bentang: 1,
  tipe: ['G', 'A', 'T', 'TA'], kondisi: [0, 0, 0, 0], maps_url: '', lat: null, lng: null,
});

const componentIndexes = [0, 1, 2, 3];

async function save(oldNo, year) {
  const lat = readNumber('lat');
  const lng = readNumber('lng');
  if (lat !== null && lng !== null && !dalamWilayah(lat, lng)
    && !confirm('Koordinat berada di luar batas wilayah kerja. Tetap simpan?')) return;

  const data = {
    nama: read('nama'), ruas_id: read('rid') || null, kecamatan: read('kec'),
    panjang: readNumber('pjg'), lebar: readNumber('lbr'), bentang: readNumber('bent'),
    tipe: componentIndexes.map((i) => read('t' + i)),
    kondisi: componentIndexes.map((i) => Number(read('c' + i))),
    maps_url: read('maps'), lat, lng,
  };
  try {
    const no = oldNo ?? read('no');
    if (oldNo) await updateJembatan(oldNo, data, year); else await createJembatan({ no, tahun: year, ...data });
    location.hash = `jbt/${year}/${no}`;
  } catch (error) {
    showErrors(error);
  }
}

export async function jembatanFormView(oldNo, year = getActiveYear()) {
  await loadYears();
  if (isYearLocked(year)) {
    notify(`Data tahun ${year} sedang dikunci oleh Super Admin. Buka kunci di Kelola Tahun terlebih dahulu.`, 'warning', { duration: 6000 });
    location.hash = oldNo ? `jbt/${year}/${oldNo}` : `jbt/${year}`;
    return;
  }
  const [ruas, existing] = await Promise.all([listRuas(), oldNo ? getJembatan(oldNo, year) : null]);
  const j = existing ?? emptyJembatan();

  page('jbt', 'Kelola Data', `Tahun ${year} · Tambah atau ubah data jembatan`, `
    <div class="card"><h3>Informasi Dasar</h3><div class="g4">
      ${field('nama', 'Nama jembatan', j.nama)}
      ${field('no', 'No. jembatan', j.no, oldNo ? 'readonly' : '')}
      ${select('rid', 'Ruas jalan (pilih dari daftar ruas)', [['', '— Tanpa ruas —'], ...ruas.map((r) => [r.id, r.nama])], j.ruas_id ?? '')}
      ${select('kec', 'Kecamatan', KECAMATAN.map((k) => [k, k]), j.kecamatan)}
      ${field('pjg', 'Panjang (m)', j.panjang)}
      ${field('lbr', 'Lebar (m)', j.lebar)}
      ${field('bent', 'Jumlah bentang', j.bentang)}
      ${field('jn', 'Jenis', jenisJembatan(j.no), 'readonly')}
    </div></div>
    <div class="card"><h3>Kondisi Komponen</h3>
      <div class="mut">Isi tipe dan kode kondisi seperti di Excel. Nilai kondisi jembatan mengikuti nilai komponen tertinggi.</div>
      <div class="g4">${KOMPONEN.map((nama, i) => `
        <div class="card"><label>${nama}</label>${field('t' + i, 'Tipe', j.tipe[i])}<br>
        ${select('c' + i, 'Kondisi', KODE_KONDISI_JEMBATAN.map((label, code) => [code, `${code} - ${label}`]), j.kondisi[i])}</div>`).join('')}
      </div></div>
    <div class="card"><h3>Lokasi Jembatan</h3><div class="g4">
      ${field('lat', 'Lintang (derajat desimal)', j.lat ?? '', 'inputmode="decimal" placeholder="-6.20000"')}
      ${field('lng', 'Bujur (derajat desimal)', j.lng ?? '', 'inputmode="decimal" placeholder="106.80000"')}
    </div>
      <button type="button" class="w" id="btn-geo">Gunakan lokasi saya</button>
      <button type="button" class="w" id="btn-open">Buka di Google Maps</button><br><br>
      ${field('maps', 'Tautan peta manual (opsional)', j.maps_url)}</div>
    <button id="btn-save">Simpan Data</button> <a class="btn w" href="#jbt/${year}${oldNo ? '/' + oldNo : ''}">Batal</a>`);

  $('#no').addEventListener('input', (event) => { $('#jn').value = jenisJembatan(event.target.value); });
  bindGeolocation($('#btn-geo'));
  $('#btn-open').addEventListener('click', () => {
    window.open(resolveMapUrl({ lat: readNumber('lat'), lng: readNumber('lng'), maps_url: read('maps') }, `${read('nama')}, ${read('kec')}`), '_blank', 'noopener');
  });
  $('#btn-save').addEventListener('click', () => save(oldNo, year));
}
