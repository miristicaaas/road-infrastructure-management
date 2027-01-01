import { AKSES, KECAMATAN, KONDISI, PERKERASAN, TOLERANSI_KM } from '../../core/constants.js';
import { $ } from '../../core/dom.js';
import { bindGeolocation, field, read, readNumber, readNumbers, select, showErrors } from '../../core/form.js';
import { fmt, percent } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { resolveMapUrl, searchUrl } from '../../core/maps.js';
import { notify } from '../../core/ui.js';
import { dalamWilayah } from '../../core/wilayah.js';
import { getActiveYear, isYearLocked, loadYears } from '../../core/year.js';
import { createRuas, getRuas, listRuas, updateRuas } from './ruas.api.js';

const emptyRuas = (id) => ({
  id, nama: '', kecamatan: KECAMATAN[0], akses: 'K', panjang: 0, lebar: 0,
  perkerasan: [0, 0, 0, 0, 0], kondisi: [0, 0, 0, 0], lhr: '', keterangan: '', maps_url: '', lat: null, lng: null,
});

const sum = (values) => values.reduce((a, b) => a + b, 0);
const query = () => `${read('nama')}, ${read('kec')}`;

function updateTotals() {
  try {
    const panjang = readNumber('pjg') || 0;
    const kondisi = readNumbers('k', 4);
    const perkerasan = readNumbers('p', 5);
    const status = (total) => (Math.abs(total - panjang) <= TOLERANSI_KM ? 'sesuai' : 'tidak sesuai');
    $('#tot').innerHTML = `Persentase dihitung otomatis. Panjang ruas ${fmt(panjang)} km · jumlah kondisi ${fmt(sum(kondisi))} km (${status(sum(kondisi))}) · jumlah perkerasan ${fmt(sum(perkerasan))} km (${status(sum(perkerasan))})`;
    $('#pcs').innerHTML = kondisi.map((v) => `<div>${percent(v, panjang)}</div>`).join('');
  } catch (error) {
    $('#tot').textContent = error.message;
    $('#pcs').textContent = '';
  }
}

async function save(id, year) {
  try {
    const lat = readNumber('lat');
    const lng = readNumber('lng');
    if (lat !== null && lng !== null && !dalamWilayah(lat, lng)
      && !confirm('Koordinat berada di luar batas wilayah kerja. Tetap simpan?')) return;

    const data = {
      nama: read('nama'), kecamatan: read('kec'), akses: read('akses'),
      panjang: readNumber('pjg'), lebar: readNumber('lbr'),
      perkerasan: readNumbers('p', 5), kondisi: readNumbers('k', 4),
      lhr: read('lhr'), keterangan: read('ket'), maps_url: read('maps'), lat, lng,
    };
    const targetId = id ?? readNumber('id');
    if (id) await updateRuas(id, data, year); else await createRuas({ id: targetId, tahun: year, ...data });
    location.hash = `ruas/${year}/${targetId}`;
  } catch (error) {
    showErrors(error);
  }
}

export async function ruasFormView(id, year = getActiveYear()) {
  await loadYears();
  if (isYearLocked(year)) {
    notify(`Data tahun ${year} sedang dikunci oleh Super Admin. Buka kunci di Kelola Tahun terlebih dahulu.`, 'warning', { duration: 6000 });
    location.hash = id ? `ruas/${year}/${id}` : `ruas/${year}`;
    return;
  }
  let r;
  if (id) {
    try {
      r = await getRuas(id, year);
    } catch {
      location.hash = `ruas/${year}`;
      return;
    }
  } else {
    const masterItems = await listRuas();
    r = emptyRuas(Math.max(0, ...masterItems.map((x) => x.id)) + 1);
  }

  page('ruas', 'Kelola Data', `Tahun ${year} · Tambah atau ubah data ruas jalan`, `
    <div class="card"><h3>Informasi Dasar (Tahun ${year})</h3><div class="g4">
      ${field('nama', 'Nama ruas jalan', r.nama)}
      ${field('id', 'No. ruas', r.id, id ? 'readonly' : 'type=number')}
      ${select('kec', 'Kecamatan', KECAMATAN.map((k) => [k, k]), r.kecamatan)}
      ${select('akses', 'Akses ke N/P/K', AKSES.map((k) => [k, k]), r.akses)}
      ${field('pjg', 'Panjang ruas (km)', r.panjang)}
      ${field('lbr', 'Lebar ruas (m)', r.lebar)}
      ${field('lhr', 'LHR (kendaraan/hari)', r.lhr, 'placeholder="Belum diisi"')}
      ${field('ket', 'Keterangan', r.keterangan, 'placeholder="Opsional"')}
    </div></div>
    <div class="card"><h3>Jenis Perkerasan (km)</h3><div class="g5">${PERKERASAN.map((l, i) => field('p' + i, l, r.perkerasan[i])).join('')}</div></div>
    <div class="card"><h3>Kondisi Jalan (km dan %)</h3><div class="mut" id="tot"></div>
      <div class="g4">${KONDISI.map((l, i) => field('k' + i, l, r.kondisi[i])).join('')}</div>
      <div class="g4 mut" id="pcs" style="margin-top:6px"></div></div>
    <div class="card"><h3>Lokasi di Peta</h3>
      <label for="maps">Tautan Google Maps / OpenStreetMap</label><input id="maps" value="${r.maps_url.replace(/"/g, '&quot;')}"><br><br>
      <button class="w" id="btn-auto">Buat otomatis dari nama ruas</button>
      <button id="btn-open">Buka di Google Maps</button></div>
    <div class="card"><h3>Koordinat Jalan</h3><div class="g4">
      ${field('lat', 'Lintang (derajat desimal)', r.lat ?? '', 'inputmode="decimal" placeholder="-6.20000"')}
      ${field('lng', 'Bujur (derajat desimal)', r.lng ?? '', 'inputmode="decimal" placeholder="106.80000"')}
    </div><button type="button" class="w" id="btn-geo">Gunakan lokasi saya</button></div>
    <button id="btn-save">Simpan Data</button> <a class="btn w" href="#ruas/${year}${id ? '/' + id : ''}">Batal</a>`);

  document.querySelectorAll('#pjg, [id^="p"], [id^="k"]').forEach((el) => el.addEventListener('input', updateTotals));
  $('#btn-auto').addEventListener('click', () => { $('#maps').value = searchUrl(query()); });
  $('#btn-open').addEventListener('click', () => {
    window.open(resolveMapUrl({ lat: readNumber('lat'), lng: readNumber('lng'), maps_url: read('maps') }, query()), '_blank', 'noopener');
  });
  bindGeolocation($('#btn-geo'));
  $('#btn-save').addEventListener('click', () => save(id, year));
  updateTotals();
}
