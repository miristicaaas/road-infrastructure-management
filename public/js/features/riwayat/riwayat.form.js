import { KOMPONEN, KONDISI, LABEL_KONDISI_RIWAYAT } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { field, read, readNumber, select, showErrors } from '../../core/form.js';
import { fmt, kondisiJembatanPill, kondisiPill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { notify } from '../../core/ui.js';
import { bindYearLockBanner, getActiveYear, isYearLocked, loadYears, yearLockBannerHtml } from '../../core/year.js';
import { getJembatan, listJembatan } from '../jembatan/jembatan.api.js';
import { getRuas, listRuas } from '../ruas/ruas.api.js';
import { getTrotoar, listTrotoar } from '../trotoar/trotoar.api.js';
import { createRiwayat, getRiwayat, updateRiwayat } from './riwayat.api.js';
import { fotoEditorHtml, mountFotoEditor } from './riwayat.foto.js';

const emptyPemeliharaan = (defaultYear) => ({
  tahun: defaultYear || getActiveYear() || new Date().getFullYear(),
  jenis: '',
  panjang: '',
  lokasi: '',
  uraian: '',
  sumber_dana: '',
  nilai: '',
  kontraktor: '',
  kondisi_sebelum: null,
  kondisi_sesudah: null,
  mode_foto: 'sebelum_sesudah',
  foto: [],
});

const nullableInt = (text) => (text === '-' || text === '' ? null : Number(text));

const worstRuasKondisiIndex = (kondisi = []) => {
  for (let i = 3; i >= 0; i--) {
    if ((Number(kondisi[i]) || 0) > 0) return i;
  }
  return 0;
};

async function loadJembatanOptions(preferredYear, years, requiredNo = '') {
  const candidates = [...new Set([preferredYear, ...years].filter(Boolean))];
  const byNo = new Map();
  for (const y of candidates) {
    try {
      const list = await listJembatan(y);
      for (const j of list) {
        if (!byNo.has(j.no)) byNo.set(j.no, j);
      }
      if (byNo.size && (!requiredNo || byNo.has(requiredNo))) break;
    } catch {
      // Lanjut ke tahun berikutnya bila gagal dimuat.
    }
  }
  return [...byNo.values()];
}

async function fetchLiveAsset(type, ref, tahun, fallbackYears = []) {
  if (!ref) return null;
  try {
    if (type === 'ruas') {
      try {
        return { data: await getRuas(ref, tahun), fromYear: tahun, exactYear: true };
      } catch {
        return { data: await getRuas(ref, null), fromYear: null, exactYear: false };
      }
    }
    if (type === 'jbt') {
      try {
        return { data: await getJembatan(ref, tahun), fromYear: tahun, exactYear: true };
      } catch {
        for (const y of fallbackYears) {
          if (y === tahun) continue;
          try {
            return { data: await getJembatan(ref, y), fromYear: y, exactYear: false };
          } catch {
            // Coba tahun tersedia lainnya.
          }
        }
        return null;
      }
    }
    const [tTahun, tNo] = String(ref).split(':');
    if (tTahun && tNo) {
      return { data: await getTrotoar(Number(tTahun), Number(tNo)), fromYear: Number(tTahun), exactYear: true };
    }
  } catch {
    return null;
  }
  return null;
}

function renderAssetStatusBox(type, assetInfo, tahun) {
  if (!assetInfo?.data) {
    return '<p class="mut" style="margin:8px 0 0">Pilih objek untuk melihat kondisi saat ini sebelum kegiatan.</p>';
  }
  const a = assetInfo.data;
  if (type === 'ruas') {
    const yearNote = assetInfo.fromYear
      ? `Data kondisi Tahun ${assetInfo.fromYear}`
      : `Belum ada data kondisi pada tahun ${tahun} (mengacu data master, akan dibuatkan catatan tahun ${tahun} bila tahun terdaftar)`;
    return `
      <div class="copy-warn-box" style="margin-top:10px;background:#f4f8ff;border-color:#c6d8f2">
        <b>Kondisi Ruas Saat Ini — ${esc(a.nama)} (${fmt(a.panjang)} km)</b>
        <div class="mut" style="font-size:12px;margin:2px 0 8px">${esc(yearNote)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${KONDISI.map((label, i) => `<span>${kondisiPill(i)} <b>${fmt(a.kondisi?.[i] ?? 0)} km</b></span>`).join('')}
        </div>
      </div>`;
  }
  if (type === 'jbt') {
    const yearNote = assetInfo.exactYear
      ? `Data kondisi Tahun ${assetInfo.fromYear}`
      : `Belum ada data kondisi pada Tahun ${tahun} (mengacu Tahun ${assetInfo.fromYear}; akan dibuatkan catatan Tahun ${tahun} bila tahun terdaftar)`;
    return `
      <div class="copy-warn-box" style="margin-top:10px;background:#f4f8ff;border-color:#c6d8f2">
        <b>Kondisi Jembatan Saat Ini — ${esc(a.nama)}</b>
        <div class="mut" style="font-size:12px;margin:2px 0 6px">${esc(yearNote)}</div>
        <div style="margin:6px 0">Nilai kondisi tertinggi: ${kondisiJembatanPill(a.nilai_kondisi)}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12.5px">
          ${KOMPONEN.map((label, i) => `<span>${esc(label)}: ${kondisiJembatanPill(a.kondisi?.[i] ?? 0)}</span>`).join('')}
        </div>
      </div>`;
  }
  return `
    <div class="copy-warn-box" style="margin-top:10px;background:#f4f8ff;border-color:#c6d8f2">
      <b>Data Trotoar Saat Ini — ${esc(a.jalan)} (Tahun ${a.tahun}, No. ${a.no})</b>
      <div style="margin:6px 0">Status kondisi: ${kondisiPill(a.kondisi ?? 0)}</div>
      <div class="mut" style="font-size:12.5px;margin-top:4px">
        Kegiatan: <b>${esc(a.kegiatan || '—')}</b> · Panjang: <b>${a.panjang === null ? '—' : `${fmt(a.panjang)} m`}</b> · Lebar: <b>${esc(a.lebar || '—')}</b>
      </div>
    </div>`;
}

/** Menyimpan data kegiatan lalu mengunggah foto baru. Mengembalikan id kegiatan yang tersimpan. */
async function save(id, objek, fotoEditor) {
  if (fotoEditor.sibuk()) {
    notify('Foto masih disiapkan. Tunggu sebentar lalu simpan lagi.', 'info');
    return id;
  }
  const ref = read('rr');
  const tahun = readNumber('thn');
  const data = {
    objek,
    ref,
    tahun,
    jenis: read('rj'),
    panjang: objek === 'ruas' ? readNumber('pjg') : 0,
    lokasi: read('lok'),
    uraian: read('ura'),
    sumber_dana: read('sd'),
    nilai: Number(read('nil') || 0),
    kontraktor: read('knt'),
    kondisi_sebelum: nullableInt(read('sbl')),
    kondisi_sesudah: nullableInt(read('ssd')),
    auto_sync: Boolean($('#auto-sync')?.checked),
    ...fotoEditor.payload(),
  };
  const komponen = objek === 'jbt'
    ? [...document.querySelectorAll('input[name="komp-target"]:checked')].map((el) => Number(el.value))
    : [];
  if (objek === 'jbt') data.komponen_target = komponen;

  const saveBtn = $('#btn-save');
  const label = saveBtn.textContent;
  saveBtn.disabled = true;
  try {
    const res = id ? await updateRiwayat(id, data) : await createRiwayat(data);
    const savedId = res.data.id;
    // Alamat halaman langsung menjadi mode ubah agar muat ulang tidak membuat catatan ganda.
    if (!id) history.replaceState(null, '', `#riw/edit/${savedId}`);
    const gagal = await fotoEditor.upload(savedId, (ke, total) => {
      saveBtn.textContent = `Mengunggah foto ${ke} dari ${total}...`;
    });
    if (gagal) {
      notify(`Data kegiatan sudah tersimpan, tetapi ${gagal} foto gagal diunggah. Klik Simpan Kegiatan untuk mencoba lagi.`, 'error', { duration: 9000 });
      return savedId;
    }
    const syncMsg = res.sync?.summary ? ` ${res.sync.summary}` : '';
    notify(`Data kegiatan berhasil disimpan.${syncMsg}`, 'success', { duration: 6000 });
    location.hash = objek === 'trotoar'
      ? `trotoar/${String(ref).replace(':', '/')}`
      : `${objek}/${tahun}/${ref}`;
    return savedId;
  } catch (error) {
    showErrors(error);
    return id;
  } finally {
    saveBtn.textContent = label;
    saveBtn.disabled = false;
  }
}

/** Dibuka dari #riw/new, #riw/new/{objek}/{ref}, #riw/new/{objek}/{ref}/{tahun}, atau #riw/edit/{id}. */
export async function riwayatFormView({ id = null, objek = 'ruas', ref = '', tahun = null }) {
  const [{ years }, existing] = await Promise.all([
    loadYears(),
    id ? getRiwayat(id) : null,
  ]);
  const type = existing?.objek ?? objek;
  const target = existing?.ref ?? ref;
  const locked = Boolean(existing || ref);
  const defaultYear = Number(tahun) || existing?.tahun || (type === 'trotoar' && target ? Number(String(target).split(':')[0]) : null) || years[0] || getActiveYear();
  const [ruas, jembatan, trotoar] = await Promise.all([
    type === 'ruas' ? listRuas() : Promise.resolve([]),
    type === 'jbt' ? loadJembatanOptions(defaultYear, years, target) : Promise.resolve([]),
    type === 'trotoar' ? listTrotoar() : Promise.resolve([]),
  ]);
  const d = existing ?? emptyPemeliharaan(defaultYear);

  const objectName = type === 'ruas' ? 'ruas jalan' : type === 'jbt' ? 'jembatan' : 'trotoar';
  const targetOptions = type === 'ruas'
    ? ruas.map((r) => [r.id, `${r.nama} · ${r.kecamatan}`])
    : type === 'jbt'
      ? jembatan.map((j) => [j.no, `${j.nama} · ${j.ruas || j.kecamatan}`])
      : trotoar.map((t) => [`${t.tahun}:${t.no}`, `${t.tahun} · No. ${t.no} · ${t.jalan} · ${t.kecamatan}`]);

  const kondisiOptions = [['-', '— Tidak diisi —'], ...(LABEL_KONDISI_RIWAYAT[type] ?? KONDISI).map((label, i) => [i, `${i} - ${label}`])];
  const lock = locked ? 'disabled' : '';
  const cancelHref = locked
    ? (type === 'trotoar' ? `trotoar/${String(target).replace(':', '/')}` : `${type}/${d.tahun}/${target}`)
    : 'riw';

  page('riw', existing ? 'Ubah Kegiatan' : 'Tambah Kegiatan', 'Catat kegiatan, dokumentasi foto, serta sinkronisasi otomatis ke data aset', `
    <div id="form-lock-banner"></div>
    <div class="card"><h3>Objek yang Dipelihara</h3><div class="g2">
      ${select('rt', 'Jenis objek', [['ruas', 'Ruas jalan'], ['jbt', 'Jembatan'], ['trotoar', 'Trotoar']], type, lock)}
      ${select('rr', `Nama ${objectName}`, [['', '— Pilih —'], ...targetOptions], target, lock)}
    </div>
    <div id="asset-live-box"></div>
    </div>

    <div class="card"><h3>Data Kegiatan</h3><div class="g4">
      ${field('thn', 'Tahun', d.tahun, 'type=number min=2000 max=2100')}
      ${field('rj', 'Jenis kegiatan', d.jenis, 'placeholder="mis. Pemeliharaan Rutin / Rehabilitasi"')}
      ${type === 'ruas' ? field('pjg', 'Panjang ditangani (km)', d.panjang, 'type=number step=any min=0') : ''}
      ${field('nil', 'Nilai pekerjaan (Rp, opsional)', d.nilai || '', 'type=number min=0 step=1000')}
    </div><br><div class="g2">
      ${field('lok', 'Lokasi / segmen (mis. STA 0+000 s/d 0+500)', d.lokasi)}
      ${field('ura', 'Uraian pekerjaan', d.uraian)}
    </div><br><div class="g2">
      ${field('sd', 'Sumber dana (opsional)', d.sumber_dana, 'placeholder="mis. APBD / DAK"')}
      ${field('knt', 'Kontraktor / pelaksana (opsional)', d.kontraktor)}
    </div></div>

    <div class="card"><h3>Dokumentasi Foto</h3>
      ${fotoEditorHtml()}
    </div>

    <div class="card"><h3>Perubahan Kondisi &amp; Sinkronisasi Otomatis</h3>
      <p class="mut" style="margin-top:0">Kegiatan yang tidak mengubah kondisi aset cukup dibiarkan &ldquo;— Tidak diisi —&rdquo;.</p>
      <div class="g2">
        ${select('sbl', 'Kondisi sebelum', kondisiOptions, d.kondisi_sebelum ?? '-')}
        ${select('ssd', 'Kondisi sesudah', kondisiOptions, d.kondisi_sesudah ?? '-')}
      </div>
      ${type === 'jbt' ? `
        <div style="margin-top:10px">
          <label>Komponen jembatan yang diperbaiki (kosongkan = otomatis perbaiki seluruh komponen yang kondisinya lebih buruk)</label>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:4px">
            ${KOMPONEN.map((label, i) => `<label class="check-row" style="margin:0"><input type="checkbox" name="komp-target" value="${i}" ${d.komponen_target?.includes(i) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}
          </div>
        </div>` : ''}
      <label class="check-row" style="margin-top:12px">
        <input type="checkbox" id="auto-sync" checked>
        <span><b>Perbarui data ${esc(objectName)} secara otomatis</b> sesuai hasil kegiatan ini (saling terhubung)</span>
      </label>
      <p class="mut" id="sync-hint" style="margin:6px 0 0">
        ${type === 'ruas'
          ? 'Saat disimpan, panjang kondisi ruas pada tahun terkait otomatis berpindah dari kondisi sebelum/rusak menuju kondisi sesudah.'
          : type === 'jbt'
            ? 'Saat disimpan, kode kondisi komponen jembatan pada tahun terkait otomatis diperbarui menuju kondisi sesudah.'
            : 'Saat disimpan, status kondisi dan nama kegiatan pada data trotoar terkait otomatis diperbarui.'}
      </p>
    </div>
    <div class="acts" style="margin-top:0">
      <button id="btn-save" type="button">Simpan Kegiatan</button>
      ${existing ? `<a class="btn w" href="#riw/laporan/${existing.id}">Lihat Laporan</a>` : ''}
      <a class="btn w" href="#${cancelHref}">Batal</a>
    </div>`);

  let savedId = id;
  let kondisiDiubahPengguna = false;
  const fotoEditor = mountFotoEditor({
    mode: d.mode_foto,
    foto: d.foto,
    onModeChange: (mode) => {
      // Kondisi yang terisi otomatis tidak boleh ikut mengubah data aset pada kegiatan tanpa sebelum–sesudah.
      if (savedId || kondisiDiubahPengguna) return;
      if (mode === 'lampiran') {
        $('#sbl').value = '-';
        $('#ssd').value = '-';
      } else {
        refreshLiveAsset(true);
      }
    },
  });

  const updateLockState = () => {
    const curYear = Number(read('thn')) || defaultYear;
    const trYear = type === 'trotoar' && read('rr') ? Number(String(read('rr')).split(':')[0]) : null;
    const lockedYear = isYearLocked(curYear) ? curYear : (trYear && isYearLocked(trYear) ? trYear : null);
    const wrap = $('#form-lock-banner');
    if (wrap) {
      wrap.innerHTML = lockedYear ? yearLockBannerHtml(lockedYear) : '';
      bindYearLockBanner(() => updateLockState());
    }
    const saveBtn = $('#btn-save');
    if (saveBtn) saveBtn.disabled = Boolean(lockedYear);
  };

  const refreshLiveAsset = async (autoFillDefaults = false) => {
    const curRef = read('rr');
    const curYear = Number(read('thn')) || defaultYear;
    const box = $('#asset-live-box');
    if (!curRef) {
      box.innerHTML = renderAssetStatusBox(type, null, curYear);
      updateLockState();
      return;
    }
    box.innerHTML = '<p class="mut" style="margin:8px 0 0">Memuat kondisi aset saat ini...</p>';
    const info = await fetchLiveAsset(type, curRef, curYear, years);
    box.innerHTML = renderAssetStatusBox(type, info, curYear);

    if (autoFillDefaults && !savedId && info?.data) {
      const a = info.data;
      const isiKondisi = fotoEditor.mode() !== 'lampiran';
      if (type === 'ruas') {
        const worst = worstRuasKondisiIndex(a.kondisi);
        if (isiKondisi && read('sbl') === '-') $('#sbl').value = String(worst);
        if (isiKondisi && read('ssd') === '-' && worst > 0) $('#ssd').value = '0';
        if (!read('pjg')) {
          const suggestedKm = worst > 0 ? Number(a.kondisi?.[worst] ?? 0) : Number(a.panjang ?? 0);
          if (suggestedKm > 0) $('#pjg').value = String(suggestedKm);
        }
      } else if (type === 'jbt') {
        if (isiKondisi && read('sbl') === '-' && Number.isInteger(a.nilai_kondisi)) {
          $('#sbl').value = String(a.nilai_kondisi);
        }
        if (isiKondisi && read('ssd') === '-' && (a.nilai_kondisi ?? 0) > 0) {
          $('#ssd').value = '0';
        }
      } else if (type === 'trotoar') {
        const trKondisi = Number(a.kondisi ?? 0);
        if (isiKondisi && read('sbl') === '-') $('#sbl').value = String(trKondisi);
        if (isiKondisi && read('ssd') === '-' && trKondisi > 0) $('#ssd').value = '0';
        if (!read('rj') && a.kegiatan) $('#rj').value = a.kegiatan;
        if (!read('knt') && a.pelaksana) $('#knt').value = a.pelaksana;
        if (!read('nil') && a.nilai) $('#nil').value = String(a.nilai);
        if (a.tahun) $('#thn').value = String(a.tahun);
      }
    }
    updateLockState();
  };

  await refreshLiveAsset(Boolean(target && !existing));
  updateLockState();

  $('#rt').addEventListener('change', (event) => riwayatFormView({ objek: event.target.value, tahun: readNumber('thn') }));
  $('#rr').addEventListener('change', () => refreshLiveAsset(true));
  $('#thn').addEventListener('change', () => { updateLockState(); refreshLiveAsset(false); });
  ['#sbl', '#ssd'].forEach((sel) => $(sel).addEventListener('change', () => { kondisiDiubahPengguna = true; }));
  $('#btn-save').addEventListener('click', async () => {
    savedId = await save(savedId, type, fotoEditor);
  });
}
