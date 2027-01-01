import { esc } from '../../core/dom.js';
import { getInstansi, logoSrc, namaDinas } from '../../core/settings.js';

export function buildLoginMarkup() {
  const inst = getInstansi();
  const logo = logoSrc();
  const year = new Date().getFullYear();
  return `
    <div class="lg">
      <div class="lg-l">
        <div class="lb">
          <img src="${esc(logo)}" alt="Logo Instansi" data-logo>
          <div>
            <b>${esc(namaDinas())}</b>
            <small>${esc(inst.unit_kerja)}</small>
          </div>
        </div>
        <div class="lg-l-body">
          <span class="lg-pill">Portal Internal · Manajemen Infrastruktur</span>
          <h1>Sistem<br>Infrastruktur Jalan</h1>
          <div class="rule"></div>
          <p>Kelola data ruas jalan, jembatan, trotoar, kegiatan, dan peta kondisi dalam satu sistem terpadu hingga laporan PDF resmi.</p>
          <ul class="lg-features">
            <li><b>Inventaris aset</b><span>Ruas jalan, jembatan, dan trotoar per tahun anggaran.</span></li>
            <li><b>Riwayat kegiatan</b><span>Dokumentasi foto, nilai pekerjaan, dan cetak PDF per kegiatan.</span></li>
            <li><b>Peta &amp; laporan resmi</b><span>Peta kondisi interaktif dan cetak laporan siap tanda tangan.</span></li>
          </ul>
        </div>
        <svg class="road" viewBox="0 0 400 110" preserveAspectRatio="none" aria-hidden="true"><path d="M0 72Q100 14 200 72T400 72" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/><path d="M50 56V98M125 48V98M200 72V98M275 96V98M350 48V98" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/><path d="M0 99H400" stroke="rgba(255,255,255,.3)" stroke-width="2"/><path d="M0 106H400" stroke="#e2bf58" stroke-width="2.5" stroke-dasharray="16 11"/></svg>
        <div class="lg-l-foot">
          <small>${esc(inst.kota)}</small>
          <small>&copy; ${year} ${esc(inst.unit_kerja)}</small>
        </div>
      </div>
      <div class="lg-r">
        <form id="login">
          <div class="lg-mbrand">
            <img src="${esc(logo)}" alt="" data-logo>
            <div><b>${esc(namaDinas())}</b><small>${esc(inst.unit_kerja)}</small></div>
          </div>
          <span class="lg-step">Masuk ke Panel Pengelolaan</span>
          <h2>Selamat Datang</h2>
          <p class="mut">Silakan masuk menggunakan akun instansi Anda.</p>
          <label for="lu">Username</label>
          <div class="ip">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>
            <input id="lu" placeholder="Masukkan username" autocomplete="username">
          </div>
          <label for="lp">Kata Sandi</label>
          <div class="ip">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
            <input id="lp" type="password" placeholder="Masukkan kata sandi" autocomplete="current-password">
            <button type="button" class="sh" id="pw-toggle">Tampilkan</button>
          </div>
          <div id="lk-box" hidden>
            <label for="lk">Kode Verifikasi</label>
            <div class="ip">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>
              <input id="lk" placeholder="6 angka atau kode pemulihan" autocomplete="one-time-code">
            </div>
          </div>
          <div class="err" id="le" role="alert"></div>
          <button class="go">Masuk ke Dashboard</button>
          <p class="mut ft">Akses pengelolaan khusus pengguna terdaftar.</p>
        </form>
        <p class="lg-r-foot">Lupa kata sandi? Hubungi Super Admin ${esc(inst.unit_kerja)}.</p>
      </div>
    </div>`;
}
