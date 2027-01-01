import { esc } from './dom.js';
import { request } from './http.js';

const DEFAULTS = {
  nama_instansi: 'Dinas Pekerjaan Umum dan Penataan Ruang Kota Contoh',
  unit_kerja: 'BINA MARGA',
  kota: 'Kota Contoh',
  tagline: 'Sistem Infrastruktur Jalan',
  alamat: '',
  kontak: '',
  footer_laporan: 'Dinas Pekerjaan Umum dan Penataan Ruang Kota Contoh — Bina Marga',
  punya_logo: false,
  updated_at: null,
};

let cached = { ...DEFAULTS };
let logoCacheBuster = '';

export function getInstansi() {
  return cached;
}

export function setInstansi(data) {
  if (data && typeof data === 'object') {
    cached = { ...DEFAULTS, ...data };
    logoCacheBuster = cached.updated_at ? `?v=${encodeURIComponent(cached.updated_at)}` : '';
  }
  return cached;
}

export function logoSrc() {
  return cached.punya_logo ? `/api/pengaturan/logo${logoCacheBuster}` : 'assets/logo.png?v=20';
}

/** Nama dinas tanpa akhiran kota, untuk tempat sempit seperti menu samping. */
export function namaDinas() {
  return cached.nama_instansi.replace(/\s+(?:Kota|Kabupaten)\s+.+$/i, '') || cached.nama_instansi;
}

/** Kop surat resmi untuk halaman cetak di dalam aplikasi (susunan sama dengan laporan PDF). */
export function kopHtml() {
  const meta = [cached.alamat, cached.kontak].filter(Boolean).join(' · ');
  return `
    <div class="kop-surat">
      <img src="${esc(logoSrc())}" alt="Logo Instansi" data-logo>
      <div>
        <div class="kop-org">${esc(cached.nama_instansi)}</div>
        ${cached.unit_kerja ? `<div class="kop-unit">${esc(cached.unit_kerja)}</div>` : ''}
        ${meta ? `<div class="kop-meta">${esc(meta)}</div>` : ''}
      </div>
    </div>`;
}

export async function loadInstansi() {
  try {
    const res = await request('GET', '/pengaturan');
    return setInstansi(res.data);
  } catch {
    return cached;
  }
}
