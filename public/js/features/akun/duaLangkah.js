import { $, esc } from '../../core/dom.js';
import { svgQr } from '../../core/qr.js';
import { formatApiError, formatDateTimeId, notify } from '../../core/ui.js';
import { aktifkanDuaLangkah, matikanDuaLangkah, siapkanDuaLangkah, statusDuaLangkah } from './akun.api.js';

const kolom = (id, label, attrs) => `<div class="dl-field"><label for="${id}">${label}</label><input id="${id}" ${attrs}></div>`;
const KODE = 'inputmode="numeric" autocomplete="one-time-code" placeholder="6 angka"';
const SANDI = 'type="password" autocomplete="current-password"';

/** Menjalankan aksi formulir; galat ditampilkan di dalam kartu. */
function saatKirim(aksi) {
  $('#dl-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const tombol = event.target.querySelector('button[type=submit]');
    tombol.disabled = true;
    $('#dl-err').textContent = '';
    try {
      await aksi();
    } catch (error) {
      if ($('#dl-err')) $('#dl-err').textContent = formatApiError(error);
    } finally {
      tombol.disabled = false;
    }
  });
}

const formulir = (isi, tombol, kelas = '') => `
  <form id="dl-form" novalidate>${isi}
    <div class="err" id="dl-err" role="alert" style="text-align:left"></div>
    <div class="acts" style="margin-bottom:0"><button type="submit" class="${kelas}">${tombol}</button></div>
  </form>`;

function tampilkanPemulihan(kotak, kode) {
  kotak.innerHTML = `
    <p><b>Verifikasi dua langkah sudah aktif.</b> Simpan kode pemulihan ini di tempat aman. Tiap kode hanya bisa dipakai sekali, saat ponsel Anda tidak ada, dan <b>tidak akan ditampilkan lagi</b>.</p>
    <ul class="dl-codes">${kode.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
    <div class="acts" style="margin-bottom:0"><button type="button" id="dl-selesai">Sudah saya simpan</button></div>`;
  $('#dl-selesai').addEventListener('click', () => muatDuaLangkah(kotak));
}

function tampilkanKunci(kotak, { kunci, uri }) {
  kotak.innerHTML = `
    <ol class="dl-steps">
      <li>Buka aplikasi autentikator di ponsel, misalnya Google Authenticator atau Aegis.</li>
      <li>Pindai kode QR, atau ketik kuncinya secara manual.</li>
      <li>Masukkan 6 angka yang muncul.</li>
    </ol>
    <div class="dl-qr">${svgQr(uri, 'Kode QR verifikasi dua langkah')}</div>
    <p class="mut">Kunci manual: <code class="dl-key">${esc(kunci.match(/.{1,4}/g).join(' '))}</code></p>
    ${formulir(kolom('dl-kode', 'Kode dari aplikasi *', KODE), 'Aktifkan')}`;
  $('#dl-kode').focus();
  saatKirim(async () => {
    const res = await aktifkanDuaLangkah($('#dl-kode').value.trim());
    notify('Verifikasi dua langkah aktif.', 'success');
    tampilkanPemulihan(kotak, res.data.kode_pemulihan);
  });
}

export async function muatDuaLangkah(kotak) {
  let status;
  try {
    status = (await statusDuaLangkah()).data;
  } catch (error) {
    kotak.innerHTML = `<p class="err">${esc(formatApiError(error))}</p>`;
    return;
  }

  if (status.aktif) {
    kotak.innerHTML = `
      <p><b>Aktif</b> sejak ${esc(formatDateTimeId(status.aktif_pada))}. Sisa kode pemulihan: ${Number(status.sisa_pemulihan)}.</p>
      ${formulir(kolom('dl-sandi', 'Kata sandi *', SANDI) + kolom('dl-kode', 'Kode autentikator atau pemulihan *', 'autocomplete="one-time-code"'), 'Matikan verifikasi', 'd')}`;
    saatKirim(async () => {
      await matikanDuaLangkah($('#dl-sandi').value, $('#dl-kode').value.trim());
      notify('Verifikasi dua langkah dimatikan.', 'success');
      await muatDuaLangkah(kotak);
    });
    return;
  }

  kotak.innerHTML = `
    <p class="mut">Setelah aktif, login memerlukan kata sandi dan kode dari ponsel Anda. Disarankan untuk semua Super Admin.</p>
    ${formulir(kolom('dl-sandi', 'Masukkan kata sandi untuk memulai *', SANDI), 'Siapkan')}`;
  saatKirim(async () => tampilkanKunci(kotak, (await siapkanDuaLangkah($('#dl-sandi').value)).data));
}
