import { KECAMATAN } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { fmt, rupiah } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { isAdmin } from '../../core/session.js';
import { kopHtml } from '../../core/settings.js';
import { isYearLocked, loadYears } from '../../core/year.js';
import { getRiwayat, listRiwayat, riwayatReportUrl } from './riwayat.api.js';
import { LABEL_KATEGORI_FOTO, detailHash, fotoKategori, kondisiRiwayat } from './riwayat.model.js';
import { loadSignatory, openReportTab, printKegiatan, saveSignatory } from './riwayat.print.js';

const LABEL_OBJEK = { ruas: 'Ruas Jalan', jbt: 'Jembatan', trotoar: 'Trotoar' };

const optionsHtml = (items, current) => items
  .map((item) => `<option value="${esc(item)}" ${String(item) === String(current) ? 'selected' : ''}>${esc(item)}</option>`)
  .join('');

function signatoryDetailsHtml(sign) {
  const hasValues = Boolean(sign.jabatan || sign.namaPejabat || sign.nip);
  return `
    <details class="riw-sign-details" ${hasValues ? 'open' : ''}>
      <summary><b>Pengesahan / Tanda Tangan Pejabat pada PDF (Opsional)</b></summary>
      <div class="g4" style="margin-top:10px">
        <div><label for="sig-tanggal">Tanggal laporan</label><input id="sig-tanggal" type="text" placeholder="otomatis hari ini" value="${esc(sign.tanggal)}"></div>
        <div><label for="sig-jabatan">Jabatan penandatangan</label><input id="sig-jabatan" type="text" placeholder="mis. Kepala Bidang Bina Marga" value="${esc(sign.jabatan)}"></div>
        <div><label for="sig-nama">Nama pejabat</label><input id="sig-nama" type="text" placeholder="Nama lengkap & gelar" value="${esc(sign.namaPejabat)}"></div>
        <div><label for="sig-nip">NIP</label><input id="sig-nip" type="text" placeholder="mis. 19780101 200501 1 001" value="${esc(sign.nip)}"></div>
      </div>
    </details>`;
}

function readSignatoryInputs() {
  const sign = {
    tanggal: ($('#sig-tanggal')?.value ?? '').trim(),
    jabatan: ($('#sig-jabatan')?.value ?? '').trim(),
    namaPejabat: ($('#sig-nama')?.value ?? '').trim(),
    nip: ($('#sig-nip')?.value ?? '').trim(),
  };
  saveSignatory(sign);
  return sign;
}

function kopPreviewHtml(title, subtitle) {
  return `
    ${kopHtml()}
    <div class="riw-report-title">
      <h3>${esc(title)}</h3>
      <div class="mut">${esc(subtitle)}</div>
    </div>`;
}

const fotoBoxHtml = (foto, judul, tone = '') => `
  <div class="riw-photo-box">
    <div class="riw-photo-bar ${tone}">${judul}</div>
    <div class="riw-photo-img">
      <img src="${esc(foto.url)}" alt="${judul}" loading="lazy">
    </div>
    ${foto.keterangan ? `<div class="riw-photo-cap">${esc(foto.keterangan)}</div>` : ''}
  </div>`;

/** Judul bagian foto, sama dengan judul_foto pada laporan PDF. */
function judulFoto(item) {
  const ada = ['sebelum', 'sesudah'].filter((k) => fotoKategori(item, k).length).map((k) => LABEL_KATEGORI_FOTO[k]);
  return ada.length ? `Dokumentasi Foto ${ada.join(' &amp; ')} Kegiatan` : 'Lampiran Foto Kegiatan';
}

/** Pratinjau foto dengan susunan yang sama seperti di PDF; kotak tanpa foto tidak ditampilkan. */
function fotoPreviewHtml(item) {
  const sebelum = fotoKategori(item, 'sebelum');
  const sesudah = fotoKategori(item, 'sesudah');
  const lampiran = fotoKategori(item, 'lampiran');
  const kotak = [];
  for (let i = 0; i < Math.max(sebelum.length, sesudah.length); i++) {
    [[sebelum, 'Foto Sebelum', 'before'], [sesudah, 'Foto Sesudah', 'after']].forEach(([daftar, judul, tone]) => {
      if (daftar[i]) kotak.push(fotoBoxHtml(daftar[i], daftar.length > 1 ? `${judul} ${i + 1}` : judul, tone));
      else if (daftar.length) kotak.push('<div></div>');
    });
  }
  return `
    ${kotak.length ? `<div class="riw-photo-pair">${kotak.join('')}</div>` : ''}
    ${kotak.length && lampiran.length ? '<h5 class="riw-photo-sub">Lampiran Foto Lainnya</h5>' : ''}
    ${lampiran.length ? `<div class="riw-photo-pair">${lampiran.map((f, i) => fotoBoxHtml(f, `Foto ${i + 1}`)).join('')}</div>` : ''}`;
}

async function renderDetailReport(id) {
  const [item] = await Promise.all([getRiwayat(id), loadYears()]);
  const sign = loadSignatory();
  const locked = isYearLocked(item.tahun);
  const objekLabel = LABEL_OBJEK[item.objek] ?? item.objek;

  page('riw', 'Laporan Kegiatan (PDF)', `Laporan detail kegiatan #${item.id} — ${item.objek_nama} (${item.tahun})`, `
    <div class="acts no-print" style="margin-top:0">
      <button type="button" id="btn-pdf-download">Cetak / Simpan PDF</button>
      <button type="button" id="btn-pdf-preview" class="w">Buka Pratinjau Cetak A4</button>
      ${isAdmin() && !locked ? `<a class="btn w" href="#riw/edit/${item.id}">Ubah / Unggah Foto</a>` : ''}
      <a class="btn w" href="#${esc(detailHash(item))}">Lihat Aset</a>
      <a class="btn w" href="#riw/laporan">Laporan Rekap</a>
      <a class="btn w" href="#riw">Kembali</a>
    </div>

    <div class="card no-print">${signatoryDetailsHtml(sign)}</div>

    <div class="card riw-report-preview">
      ${kopPreviewHtml(`LAPORAN KEGIATAN ${objekLabel.toUpperCase()}`, `Catatan #${item.id} · Tahun ${item.tahun} · ${item.objek_nama}`)}

      <h4 class="riw-sec-head">1. Informasi Pekerjaan</h4>
      <div class="g2">
        <div>
          <div class="kv"><span>Jenis Objek</span><b>${esc(objekLabel)}</b></div>
          <div class="kv"><span>Nama Objek</span><b>${esc(item.objek_nama || '—')}</b></div>
          <div class="kv"><span>Kecamatan</span><b>${esc(item.kecamatan || '—')}</b></div>
          <div class="kv"><span>Jenis Kegiatan</span><b>${esc(item.jenis)}</b></div>
          <div class="kv"><span>Lokasi / Segmen</span><b>${esc(item.lokasi || '—')}</b></div>
        </div>
        <div>
          <div class="kv"><span>Tahun Pelaksanaan</span><b>${item.tahun}</b></div>
          <div class="kv"><span>Panjang Ditangani</span><b>${item.objek === 'ruas' ? `${fmt(item.panjang)} km` : '—'}</b></div>
          <div class="kv"><span>Perubahan Kondisi</span><b>${esc(kondisiRiwayat(item))}</b></div>
          <div class="kv"><span>Nilai Pekerjaan</span><b>${rupiah(item.nilai)}</b></div>
          <div class="kv"><span>Sumber Dana / Pelaksana</span><b>${esc([item.sumber_dana, item.kontraktor].filter(Boolean).join(' · ') || '—')}</b></div>
        </div>
      </div>

      <h4 class="riw-sec-head">2. Uraian Pekerjaan</h4>
      <p style="margin:6px 0 0;white-space:pre-line">${esc(item.uraian || 'Tidak ada uraian tambahan.')}</p>

      ${item.foto.length ? `
        <h4 class="riw-sec-head">3. ${judulFoto(item)} (${item.foto.length} foto)</h4>
        ${fotoPreviewHtml(item)}` : ''}
    </div>`);

  $('#btn-pdf-download').addEventListener('click', () => {
    readSignatoryInputs();
    printKegiatan(item.id);
  });

  $('#btn-pdf-preview').addEventListener('click', () => {
    openReportTab(riwayatReportUrl({ id: item.id, ...readSignatoryInputs() }), { format: 'preview', jumlah: 1 });
  });
}

async function renderRekapReport(query) {
  const [items] = await Promise.all([listRiwayat(), loadYears()]);
  const years = [...new Set(items.map((x) => x.tahun))].sort((a, b) => b - a);
  const allJenis = [...new Set(items.map((x) => x.jenis))].sort((a, b) => a.localeCompare(b, 'id'));
  const sign = loadSignatory();

  const state = {
    tahun: query.get('tahun') ?? '',
    kecamatan: query.get('kecamatan') ?? '',
    objek: query.get('objek') ?? '',
    jenis: query.get('jenis') ?? '',
    q: query.get('q') ?? '',
    foto: query.get('foto') !== '0',
    hanyaFoto: query.get('hanya_foto') === '1',
    orientasi: query.get('orientasi') === 'landscape' ? 'landscape' : 'portrait',
  };

  page('riw', 'Laporan Kegiatan (PDF)', 'Susun dan cetak / simpan laporan kegiatan ke PDF lengkap dengan dokumentasi foto', `
    <div class="card no-print">
      <h3 style="margin-top:0">Pengaturan Laporan Kegiatan</h3>
      <div class="bar list-filter list-filter-dok" style="margin-bottom:10px">
        <input id="rep-q" type="search" aria-label="Kata kunci" placeholder="Cari ruas, lokasi, uraian..." value="${esc(state.q)}">
        <select id="rep-tahun" aria-label="Tahun"><option value="">Semua tahun</option>${optionsHtml(years, state.tahun)}</select>
        <select id="rep-kec" aria-label="Kecamatan"><option value="">Semua kecamatan</option>${optionsHtml(KECAMATAN, state.kecamatan)}</select>
        <select id="rep-objek" aria-label="Objek">
          <option value="">Semua objek</option>
          <option value="ruas" ${state.objek === 'ruas' ? 'selected' : ''}>Ruas Jalan</option>
          <option value="jbt" ${state.objek === 'jbt' ? 'selected' : ''}>Jembatan</option>
          <option value="trotoar" ${state.objek === 'trotoar' ? 'selected' : ''}>Trotoar</option>
        </select>
        <select id="rep-jenis" aria-label="Jenis kegiatan"><option value="">Semua jenis</option>${optionsHtml(allJenis, state.jenis)}</select>
        <select id="rep-orientasi" aria-label="Orientasi kertas">
          <option value="portrait" ${state.orientasi === 'portrait' ? 'selected' : ''}>A4 Portrait</option>
          <option value="landscape" ${state.orientasi === 'landscape' ? 'selected' : ''}>A4 Landscape</option>
        </select>
      </div>
      <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
        <label class="check-row" style="margin:0">
          <input type="checkbox" id="rep-foto" ${state.foto ? 'checked' : ''}>
          <span>Sertakan Lampiran Foto</span>
        </label>
        <label class="check-row" style="margin:0">
          <input type="checkbox" id="rep-hanya-foto" ${state.hanyaFoto ? 'checked' : ''}>
          <span>Tampilkan hanya kegiatan yang memiliki foto</span>
        </label>
      </div>
      ${signatoryDetailsHtml(sign)}
      <div class="acts" style="margin-bottom:0">
        <button type="button" id="rep-download-pdf">Unduh / Simpan PDF</button>
        <button type="button" id="rep-open-preview" class="w">Buka Pratinjau Cetak A4</button>
        <a class="btn w" href="#riw">Kembali ke Kegiatan</a>
      </div>
    </div>

    <div id="rep-live-preview" class="card riw-report-preview"></div>`);

  const getFiltered = () => {
    const kw = state.q.trim().toLowerCase();
    return items.filter((x) => {
      if (state.tahun && x.tahun !== Number(state.tahun)) return false;
      if (state.kecamatan && x.kecamatan !== state.kecamatan) return false;
      if (state.objek && x.objek !== state.objek) return false;
      if (state.jenis && x.jenis !== state.jenis) return false;
      if (state.hanyaFoto && !x.foto.length) return false;
      if (kw && !`${x.objek_nama} ${x.jenis} ${x.lokasi} ${x.uraian} ${x.kecamatan} ${x.kontraktor}`.toLowerCase().includes(kw)) return false;
      return true;
    });
  };

  const drawPreview = () => {
    const rows = getFiltered();
    const totalKm = rows.reduce((s, r) => s + (r.objek === 'ruas' ? Number(r.panjang || 0) : 0), 0);
    const totalNilai = rows.reduce((s, r) => s + Number(r.nilai || 0), 0);
    const withFoto = rows.filter((r) => r.foto.length);
    const totalFoto = rows.reduce((s, r) => s + r.foto.length, 0);

    const parts = [];
    if (state.tahun) parts.push(`Tahun ${state.tahun}`);
    if (state.objek) parts.push(`Objek: ${LABEL_OBJEK[state.objek] ?? state.objek}`);
    if (state.kecamatan) parts.push(`Kec. ${state.kecamatan}`);
    if (state.jenis) parts.push(`Jenis: ${state.jenis}`);
    if (state.hanyaFoto) parts.push('Hanya yang memiliki foto');
    const sub = parts.length ? parts.join(' · ') : 'Seluruh Data Kegiatan';

    $('#rep-live-preview').innerHTML = `
      ${kopPreviewHtml('LAPORAN REKAPITULASI KEGIATAN', sub)}

      <div class="${totalFoto ? 'g4' : 'g3'}" style="margin:14px 0">
        <div class="kpi"><small>Total Kegiatan</small><b>${rows.length}</b><div class="mut">Catatan kegiatan</div></div>
        <div class="kpi"><small>Panjang Jalan Dipelihara</small><b>${fmt(totalKm)} km</b><div class="mut">Segmen ruas jalan</div></div>
        <div class="kpi"><small>Total Nilai Pekerjaan</small><b>${totalNilai > 0 ? rupiah(totalNilai) : 'Rp 0'}</b><div class="mut">Sesuai nilai tercatat</div></div>
        ${totalFoto ? `<div class="kpi"><small>Dokumentasi Foto</small><b>${withFoto.length} / ${rows.length}</b><div class="mut">Kegiatan berfoto · ${totalFoto} foto</div></div>` : ''}
      </div>

      <h4 class="riw-sec-head">1. Rekapitulasi Kegiatan</h4>
      <table>
        <tr><th>No<th>Tahun<th>Objek &amp; Nama<th>Jenis &amp; Lokasi<th class="num">Panjang<th>Kondisi<th class="num">Nilai${totalFoto ? '<th>Foto' : ''}<th class="no-print">Detail</tr>
        ${rows.map((r, i) => `
          <tr>
            <td>${i + 1}
            <td>${r.tahun}
            <td><b>${esc(r.objek_nama || '—')}</b><div class="mut">${esc(LABEL_OBJEK[r.objek] ?? r.objek)}${r.kecamatan ? ` · ${esc(r.kecamatan)}` : ''}</div>
            <td>${esc(r.jenis)}${r.lokasi ? `<div class="mut">${esc(r.lokasi)}</div>` : ''}
            <td class="num">${r.objek === 'ruas' ? `${fmt(r.panjang)} km` : '—'}
            <td>${esc(kondisiRiwayat(r))}
            <td class="num">${rupiah(r.nilai)}
            ${totalFoto ? `<td>${r.foto.length ? `<span class="riw-foto-badge full">${r.foto.length} foto</span>` : '—'}` : ''}
            <td class="no-print riw-aksi"><button type="button" class="sm" data-print-kegiatan="${r.id}">Cetak PDF</button><a href="#riw/laporan/${r.id}">Lihat</a>
          </tr>`).join('') || '<tr><td colspan="9" class="mut">Tidak ada data kegiatan yang cocok dengan filter.</tr>'}
      </table>

      ${state.foto && withFoto.length ? `
        <h4 class="riw-sec-head">2. Lampiran Dokumentasi Foto (${withFoto.length} Kegiatan)</h4>
        ${withFoto.map((r, i) => `
          <div class="riw-photo-record">
            <div class="riw-photo-record-head">
              <div>
                <b>${i + 1}. ${esc(r.objek_nama || '—')} — ${esc(r.jenis)} (${r.tahun})</b>
                <div class="mut">${esc(LABEL_OBJEK[r.objek] ?? r.objek)}${r.kecamatan ? ` · ${esc(r.kecamatan)}` : ''}${r.lokasi ? ` · ${esc(r.lokasi)}` : ''} · Kondisi: ${esc(kondisiRiwayat(r))}</div>
              </div>
              <a class="btn w sm no-print" href="#riw/laporan/${r.id}">PDF Detail</a>
            </div>
            ${fotoPreviewHtml(r)}
          </div>`).join('')}` : ''}`;
  };

  let timer = null;
  $('#rep-q').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = e.target.value; drawPreview(); }, 180);
  });
  [['rep-tahun', 'tahun'], ['rep-kec', 'kecamatan'], ['rep-objek', 'objek'], ['rep-jenis', 'jenis'], ['rep-orientasi', 'orientasi']]
    .forEach(([elId, key]) => {
      $('#' + elId).addEventListener('change', (e) => {
        state[key] = e.target.value;
        drawPreview();
      });
    });
  $('#rep-foto').addEventListener('change', (e) => { state.foto = e.target.checked; drawPreview(); });
  $('#rep-hanya-foto').addEventListener('change', (e) => { state.hanyaFoto = e.target.checked; drawPreview(); });

  const buildUrl = (autoprint) => riwayatReportUrl({
    tahun: state.tahun,
    kecamatan: state.kecamatan,
    objek: state.objek,
    jenis: state.jenis,
    q: state.q.trim(),
    foto: state.foto,
    hanyaFoto: state.hanyaFoto,
    orientasi: state.orientasi,
    ...readSignatoryInputs(),
    autoprint,
  });

  $('#rep-download-pdf').addEventListener('click', () => {
    const count = getFiltered().length;
    openReportTab(buildUrl(true), { format: 'pdf', jumlah: count });
  });

  $('#rep-open-preview').addEventListener('click', () => {
    const count = getFiltered().length;
    openReportTab(buildUrl(false), { format: 'preview', jumlah: count });
  });

  drawPreview();
}

/** Halaman khusus Laporan Kegiatan (#riw/laporan atau #riw/laporan/{id}). */
export async function riwayatReportView({ id = null, query = new URLSearchParams() } = {}) {
  if (id) {
    return renderDetailReport(id);
  }
  return renderRekapReport(query);
}
