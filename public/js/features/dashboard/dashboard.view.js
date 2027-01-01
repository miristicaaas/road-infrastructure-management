import { KODE_KONDISI_JEMBATAN, KONDISI, KONDISI_WARNA } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { dominantKondisi, dominantPerkerasan, fmt, kondisiPill, percent, rupiah } from '../../core/format.js';
import { ICON } from '../../core/icons.js';
import { page } from '../../core/layout.js';
import { currentUser } from '../../core/session.js';
import { formatApiError } from '../../core/ui.js';
import { getActiveYear, loadYears, setActiveYear, yearOptionLabel } from '../../core/year.js';
import { getDashboard } from './dashboard.api.js';
import {
  bindSvgTooltips,
  svgConditionDonut,
  svgConditionStackedTrend,
  svgGauge,
  svgHandlingTrend,
  svgHorizontalBars,
  svgTrotoarTrend,
  svgYearlyComparison,
} from './dashboard.charts.js';

const BAR_COLOR = '#1f3d6b';
const TROTOAR_COLOR = '#4a6f94';

const icon = (key) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[key] ?? ''}</svg>`;

const formatDelta = (value, unit = '', digits = 1) => {
  if (value === null || value === undefined) return '';
  const sign = value > 0 ? '+' : '';
  const cls = value > 0 ? 'delta-pos' : (value < 0 ? 'delta-neg' : 'delta-zero');
  return `<span class="delta ${cls}">${sign}${esc(fmt(value, digits))}${esc(unit)}</span>`;
};

const greeting = () => {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
};

const damagedRoadRow = (r, year) => `
  <tr data-go="ruas/${year}/${r.id}" tabindex="0">
    <td><b>${esc(r.nama)}</b><small class="cell-sub">${esc(r.kecamatan)} · ${dominantPerkerasan(r.perkerasan)}</small></td>
    <td class="num">${fmt(r.panjang)}&nbsp;km</td>
    <td>${kondisiPill(dominantKondisi(r.kondisi))}</td>
    <td class="num"><b>${fmt(r.rusak_berat_km)}&nbsp;km</b><small class="cell-sub">${fmt(r.rusak_berat_pct, 1)}% dari panjang</small></td>
  </tr>`;

/** Kartu angka utama dengan ikon. */
const kpiCard = ({ go, iconKey, label, value, caption, delta = '' }) => `
  <div class="card kpi kpi-ico-card kpi-link" data-go="${esc(go)}" tabindex="0">
    <div class="kpi-top">
      <small>${esc(label)}</small>
      <span class="kpi-glyph">${icon(iconKey)}</span>
    </div>
    <b>${value}</b>
    <small>${caption}${delta ? ` ${delta}` : ''}</small>
  </div>`;

/** Panel kelengkapan data: hitungan kekurangan + persentase kelengkapan. */
function completenessPanel(kel, ruasTotal, jbtTotal, year) {
  const items = [
    ['Koordinat ruas jalan', kel.ruas_tanpa_koordinat, ruasTotal, `ruas/${year}?tanpa_koordinat=1`, 'ruas tanpa koordinat'],
    ['LHR ruas jalan', kel.ruas_lhr_kosong, ruasTotal, `ruas/${year}?lhr_kosong=1`, 'ruas belum diisi'],
    ['Koordinat jembatan', kel.jembatan_tanpa_koordinat, jbtTotal, `jbt/${year}?tanpa_koordinat=1`, 'jembatan tanpa koordinat'],
    ['Keterkaitan jembatan–ruas', kel.jembatan_tanpa_ruas, jbtTotal, `jbt/${year}?tanpa_ruas=1`, 'jembatan tanpa ruas'],
  ];
  const scored = items.filter(([, , total]) => total > 0);
  const overall = scored.length
    ? scored.reduce((sum, [, missing, total]) => sum + Math.max(0, (total - missing) / total), 0) / scored.length * 100
    : null;

  const rows = items.map(([label, missing, total, href, unit]) => {
    const pct = total > 0 ? Math.max(0, ((total - missing) / total) * 100) : 0;
    const tone = pct >= 95 ? 'ok' : (pct >= 80 ? 'warn' : 'low');
    return `
      <a class="comp-row" href="#${esc(href)}">
        <span class="comp-row-head">
          <span>${esc(label)}</span>
          <b class="tone-${tone}">${total > 0 ? `${fmt(pct, 0)}%` : '—'}</b>
        </span>
        <span class="comp-track"><span class="comp-fill tone-${tone}" style="width:${pct.toFixed(1)}%"></span></span>
        <small>${missing > 0 ? `${fmt(missing, 0)} ${esc(unit)} dari ${fmt(total, 0)}` : 'Lengkap'}</small>
      </a>`;
  }).join('');

  return `
    <div class="card comp-card">
      <h3>Kelengkapan Data</h3>
      ${overall !== null ? `
        <div class="comp-score">
          <b>${fmt(overall, 0)}<span>%</span></b>
          <span>Skor kelengkapan rata-rata tahun ${esc(year)}. Klik baris untuk melihat data yang perlu dilengkapi.</span>
        </div>` : ''}
      <div class="comp-list">${rows}</div>
    </div>`;
}

const buildDashboardHash = ({ mode, tahun, pembanding, dari, sampai }) => {
  const qs = new URLSearchParams();
  if (mode && mode !== 'tahun') qs.set('mode', mode);
  if (tahun) qs.set('tahun', String(tahun));
  if (pembanding !== undefined && pembanding !== null && pembanding !== '') qs.set('pembanding', String(pembanding));
  if (mode === 'rentang' && dari && sampai) {
    qs.set('dari', String(dari));
    qs.set('sampai', String(sampai));
  }
  const str = qs.toString();
  return str ? `dashboard?${str}` : 'dashboard';
};

export async function dashboardView(_params = [], query = new URLSearchParams()) {
  const { years, defaultYear } = await loadYears();
  const mode = ['tahun', 'rentang', 'semua'].includes(query.get('mode')) ? query.get('mode') : 'tahun';
  const requestedYear = Number(query.get('tahun'));
  const activeYear = years.includes(requestedYear) ? requestedYear : (years.includes(getActiveYear()) ? getActiveYear() : defaultYear);
  setActiveYear(activeYear);

  const rawCompare = query.get('pembanding');
  let compareYear = '';
  if (rawCompare === 'none') {
    compareYear = 'none';
  } else if (rawCompare && years.includes(Number(rawCompare)) && Number(rawCompare) !== activeYear) {
    compareYear = String(Number(rawCompare));
  } else {
    const prev = years.find((y) => y < activeYear);
    compareYear = prev ? String(prev) : 'none';
  }

  const minYear = years[years.length - 1] ?? activeYear;
  const maxYear = years[0] ?? activeYear;
  const dari = years.includes(Number(query.get('dari'))) ? Number(query.get('dari')) : minYear;
  const sampai = years.includes(Number(query.get('sampai'))) ? Number(query.get('sampai')) : maxYear;

  const user = currentUser();
  const firstName = (user?.full_name || user?.username || '').trim();

  page('dashboard', 'Dashboard', `Ringkasan inventarisasi tahun ${activeYear}`, `
    <div class="dash-hero">
      <div class="dash-hero-main">
        <span class="dash-hero-eyebrow">${esc(greeting())}${firstName ? `, ${esc(firstName)}` : ''}</span>
        <h2>Ringkasan Inventarisasi ${mode === 'semua' ? 'Seluruh Periode' : (mode === 'rentang' ? `${dari}–${sampai}` : `Tahun ${activeYear}`)}</h2>
        <p class="dash-hero-text" id="dash-hero-text">Memuat ringkasan dari server…</p>
        <div class="dash-hero-filter no-print">
          <label>
            <span>Periode</span>
            <select id="df-mode">
              <option value="tahun" ${mode === 'tahun' ? 'selected' : ''}>Per tahun</option>
              <option value="rentang" ${mode === 'rentang' ? 'selected' : ''}>Rentang tahun</option>
              <option value="semua" ${mode === 'semua' ? 'selected' : ''}>Seluruh periode</option>
            </select>
          </label>
          <label>
            <span>Tahun</span>
            <select id="df-tahun">
              ${years.map((y) => `<option value="${y}" ${y === activeYear ? 'selected' : ''}>${yearOptionLabel(y)}</option>`).join('')}
            </select>
          </label>
          <label>
            <span>Pembanding</span>
            <select id="df-pembanding">
              <option value="none" ${compareYear === 'none' ? 'selected' : ''}>Tanpa pembanding</option>
              ${years.filter((y) => y !== activeYear).map((y) => `<option value="${y}" ${String(y) === compareYear ? 'selected' : ''}>Tahun ${y}</option>`).join('')}
            </select>
          </label>
          <label id="df-range-from-wrap" ${mode !== 'rentang' ? 'hidden' : ''}>
            <span>Dari</span>
            <select id="df-dari">
              ${[...years].reverse().map((y) => `<option value="${y}" ${y === dari ? 'selected' : ''}>${y}</option>`).join('')}
            </select>
          </label>
          <label id="df-range-to-wrap" ${mode !== 'rentang' ? 'hidden' : ''}>
            <span>Sampai</span>
            <select id="df-sampai">
              ${[...years].reverse().map((y) => `<option value="${y}" ${y === sampai ? 'selected' : ''}>${y}</option>`).join('')}
            </select>
          </label>
          <div class="dash-hero-acts">
            <button type="button" class="ghost" id="df-reset">Reset</button>
            <a class="ghost btn" href="#tahun">Kelola tahun</a>
          </div>
        </div>
      </div>
      <div class="dash-hero-gauge" id="dash-gauge" aria-live="polite"></div>
    </div>
    <div id="dash-body"><div class="card"><p class="mut">Memuat ringkasan dashboard dari server…</p></div></div>`);

  const navigateWithFilters = () => {
    const nextMode = $('#df-mode').value;
    const nextTahun = Number($('#df-tahun').value);
    const nextCompare = $('#df-pembanding').value;
    const nextDari = Number($('#df-dari').value);
    const nextSampai = Number($('#df-sampai').value);
    setActiveYear(nextTahun);
    location.hash = buildDashboardHash({
      mode: nextMode,
      tahun: nextTahun,
      pembanding: nextCompare === String(nextTahun) ? 'none' : nextCompare,
      dari: Math.min(nextDari, nextSampai),
      sampai: Math.max(nextDari, nextSampai),
    });
  };

  ['df-mode', 'df-tahun', 'df-pembanding', 'df-dari', 'df-sampai'].forEach((id) => {
    $('#' + id).addEventListener('change', navigateWithFilters);
  });
  $('#df-reset').addEventListener('click', () => {
    setActiveYear(defaultYear);
    location.hash = 'dashboard';
  });

  const renderBody = async () => {
    const container = $('#dash-body');
    if (!container) return;
    container.innerHTML = '<div class="card"><p class="mut">Memuat ringkasan dashboard dari server…</p></div>';

    try {
      const d = await getDashboard({
        mode,
        tahun: activeYear,
        pembanding: compareYear,
        dari: mode === 'rentang' ? dari : undefined,
        sampai: mode === 'rentang' ? sampai : undefined,
      });

      const compLabel = d.tahun_pembanding ? ` vs ${d.tahun_pembanding}` : '';
      const ruas = d.ruas;
      const jbt = d.jembatan;
      const tr = d.trotoar;
      const kel = d.kelengkapan;
      const year = d.tahun_aktif;
      const trotoarTarget = d.mode === 'tahun' ? String(year) : 'semua';
      const periodLabel = d.mode === 'tahun' ? String(year) : (d.mode === 'rentang' ? `${d.rentang.dari}–${d.rentang.sampai}` : 'semua tahun');

      // ---- Ringkasan kalimat & gauge di hero ----
      const heroText = $('#dash-hero-text');
      if (heroText) {
        if (ruas.has_data) {
          const mantapDelta = ruas.selisih?.mantap_pct;
          const deltaText = (mantapDelta !== null && mantapDelta !== undefined && d.tahun_pembanding)
            ? `, ${mantapDelta >= 0 ? 'naik' : 'turun'} ${fmt(Math.abs(mantapDelta), 1)} poin dibanding ${d.tahun_pembanding}`
            : '';
          heroText.innerHTML = `Tercatat <b>${fmt(ruas.jumlah, 0)} ruas jalan</b> sepanjang <b>${fmt(ruas.total_km, 2)}&nbsp;km</b>${jbt.has_data ? ` dan <b>${fmt(jbt.jumlah, 0)} jembatan</b>` : ''} pada tahun ${esc(year)}. Sebanyak <b>${fmt(ruas.mantap_pct, 1)}%</b> panjang jalan dalam kondisi mantap${esc(deltaText)}.`;
        } else {
          heroText.textContent = `Belum ada data ruas jalan pada tahun ${year}. Tambahkan data melalui menu Ruas Jalan atau Ekspor / Impor.`;
        }
      }
      const gauge = $('#dash-gauge');
      if (gauge) {
        gauge.innerHTML = ruas.has_data
          ? svgGauge(ruas.mantap_pct, {
            label: 'Kondisi mantap',
            sub: `${esc(fmt(ruas.mantap_km, 2))}&nbsp;km dari ${esc(fmt(ruas.total_km, 2))}&nbsp;km`,
          })
          : '';
      }

      // ---- Data grafik ----
      const ruasDonutSegs = KONDISI.map((label, i) => ({
        label,
        value: ruas.kondisi_km[i],
        display: `${fmt(ruas.kondisi_km[i], 2)} km`,
        color: KONDISI_WARNA[i],
        go: `ruas/${year}?kondisi=${i}`,
      }));

      const jbtBars = KODE_KONDISI_JEMBATAN.map((label, i) => ({
        label: `${i} · ${label}`,
        value: jbt.counts_per_kode[i],
        display: `${jbt.counts_per_kode[i]} (${percent(jbt.counts_per_kode[i], jbt.jumlah)})`,
        color: KONDISI_WARNA[Math.min(i, 3)],
        go: `jbt/${year}?kondisi=${i}`,
      }));

      const roadKecBars = ruas.per_kecamatan.map((x) => ({
        label: x.nama,
        value: x.panjang,
        display: `${fmt(x.panjang, 2)} km (${x.jumlah})`,
        color: BAR_COLOR,
        go: `ruas/${year}?kecamatan=${encodeURIComponent(x.nama)}`,
        tip: `${x.nama}: ${x.jumlah} ruas · ${fmt(x.panjang, 2)} km (Mantap ${fmt(x.mantap_km, 2)} km)`,
      }));

      const jbtKecBars = jbt.per_kecamatan.map((x) => ({
        label: x.nama,
        value: x.jumlah,
        display: `${x.jumlah} jembatan`,
        color: BAR_COLOR,
        go: `jbt/${year}?kecamatan=${encodeURIComponent(x.nama)}`,
        tip: `${x.nama}: ${x.jumlah} jembatan (Baik ${x.baik}, Sedang ${x.sedang}, Rusak ${x.rusak})`,
      }));

      const trotoarKecBars = tr.per_kecamatan.map((x) => ({
        label: x.nama,
        value: x.total_panjang_m,
        display: `${fmt(x.total_panjang_m, 1)} m (${x.jumlah})`,
        color: TROTOAR_COLOR,
        go: `trotoar/${trotoarTarget}?kecamatan=${encodeURIComponent(x.nama)}`,
        tip: `${x.nama}: ${x.jumlah} kegiatan · total panjang terdata ${fmt(x.total_panjang_m, 1)} m`,
      }));

      const trotoarKondisiCounts = Array.isArray(tr.kondisi_counts) ? tr.kondisi_counts : [0, 0, 0, 0];
      const trotoarKondisiBars = KONDISI.map((label, i) => ({
        label,
        value: trotoarKondisiCounts[i] ?? 0,
        display: `${trotoarKondisiCounts[i] ?? 0} (${percent(trotoarKondisiCounts[i] ?? 0, tr.jumlah)})`,
        color: KONDISI_WARNA[i],
        go: `trotoar/${trotoarTarget}?kondisi=${i}`,
      }));

      // ---- Kegiatan pada periode aktif ----
      const tp = Array.isArray(d.tren_penanganan) ? d.tren_penanganan : [];
      const tpScope = d.mode === 'tahun' ? tp.filter((r) => Number(r.tahun) === Number(year)) : tp;
      const pmJumlah = tpScope.reduce((sum, r) => sum + Number(r.jumlah || 0), 0);
      const pmNilai = tpScope.reduce((sum, r) => sum + Number(r.total_nilai || 0), 0);

      const noData = (what) => `<p class="mut empty-note">Belum ada data ${what} untuk tahun ${esc(year)}.</p>`;

      container.innerHTML = `
        <div class="g4 dash-kpis">
          ${kpiCard({
            go: `ruas/${year}`,
            iconKey: 'ruas',
            label: 'Ruas jalan',
            value: ruas.has_data ? fmt(ruas.jumlah, 0) : '—',
            caption: ruas.has_data ? `${fmt(ruas.total_km, 2)}&nbsp;km total` : 'Belum ada data',
            delta: ruas.selisih ? formatDelta(ruas.selisih.total_km, ` km${compLabel}`, 2) : '',
          })}
          ${kpiCard({
            go: `jbt/${year}`,
            iconKey: 'jbt',
            label: 'Jembatan',
            value: jbt.has_data ? fmt(jbt.jumlah, 0) : '—',
            caption: jbt.has_data ? `Baik ${jbt.baik} · Sedang ${jbt.sedang} · Rusak ${jbt.rusak_total}` : 'Belum ada data',
            delta: jbt.selisih ? formatDelta(jbt.selisih.jumlah, ` unit${compLabel}`, 0) : '',
          })}
          ${kpiCard({
            go: `trotoar/${trotoarTarget}`,
            iconKey: 'trotoar',
            label: `Trotoar (${periodLabel})`,
            value: tr.has_data ? fmt(tr.jumlah, 0) : '—',
            caption: tr.has_data ? `${fmt(tr.total_panjang_m, 1)}&nbsp;m terdata · Rusak ${tr.rusak_total ?? 0}` : 'Belum ada data',
            delta: tr.selisih ? formatDelta(tr.selisih.total_panjang_m, ` m${compLabel}`, 1) : '',
          })}
          ${kpiCard({
            go: 'riw',
            iconKey: 'riw',
            label: `Kegiatan (${periodLabel})`,
            value: fmt(pmJumlah, 0),
            caption: pmJumlah ? `Nilai ${esc(rupiah(pmNilai))}` : 'Belum ada kegiatan',
          })}
        </div>

        <div class="dash-grid">
          <div class="dash-col">
            <div class="card">
              <h3>Distribusi Kondisi Ruas Jalan</h3>
              <p class="mut card-lead">Panjang jalan per kategori kondisi tahun ${esc(year)}. Klik segmen atau legenda untuk membuka daftar ruas.</p>
              ${ruas.has_data
                ? svgConditionDonut(ruasDonutSegs, `${fmt(ruas.total_km, 1)} km`, `${ruas.jumlah} ruas`)
                : noData('ruas jalan')}
            </div>
            <div class="card">
              <h3>Perkembangan Kondisi Antartahun</h3>
              <p class="mut card-lead">Tahun tanpa catatan ditampilkan kosong (tidak dikarang). Klik batang untuk membuka tahun tersebut.</p>
              ${svgConditionStackedTrend(d.tren_tahunan)}
            </div>
            <div class="card">
              <h3>Sebaran per Kecamatan</h3>
              <div class="dash-split">
                <div>
                  <h4 class="dash-sub">Panjang jalan</h4>
                  ${ruas.has_data ? svgHorizontalBars(roadKecBars, { emptyText: 'Belum ada data ruas per kecamatan.' }) : noData('ruas jalan')}
                </div>
                <div>
                  <h4 class="dash-sub">Jumlah jembatan</h4>
                  ${jbt.has_data ? svgHorizontalBars(jbtKecBars, { emptyText: 'Belum ada data jembatan per kecamatan.' }) : noData('jembatan')}
                </div>
              </div>
            </div>
          </div>
          <div class="dash-col">
            ${completenessPanel(kel, ruas.has_data ? ruas.jumlah : 0, jbt.has_data ? jbt.jumlah : 0, year)}
            <div class="card">
              <h3>Kondisi Jembatan</h3>
              <p class="mut card-lead">Menurut kode komponen tertinggi (0 Baik s.d. 5 Runtuh).</p>
              ${jbt.has_data
                ? svgHorizontalBars(jbtBars, { emptyText: `Belum ada data jembatan tahun ${year}.` })
                : noData('jembatan')}
            </div>
            <div class="card">
              <h3>Perbandingan Tahunan</h3>
              <p class="mut card-lead">${d.tahun_pembanding ? `Tahun ${esc(year)} dibanding ${esc(d.tahun_pembanding)}.` : 'Pilih tahun pembanding pada bagian atas.'}</p>
              ${svgYearlyComparison(d)}
            </div>
          </div>
        </div>

        <div class="card">
          <h3>Trotoar</h3>
          <p class="mut card-lead">Status kondisi mengikuti skala jalan. Klik batang untuk membuka daftar trotoar terkait.</p>
          <div class="dash-split dash-split-3">
            <div>
              <h4 class="dash-sub">Kondisi</h4>
              ${tr.has_data
                ? svgHorizontalBars(trotoarKondisiBars, { emptyText: 'Belum ada data trotoar pada periode terpilih.' })
                : '<p class="mut empty-note">Belum ada data trotoar pada periode terpilih.</p>'}
            </div>
            <div>
              <h4 class="dash-sub">Panjang terdata per kecamatan</h4>
              ${tr.has_data
                ? svgHorizontalBars(trotoarKecBars, { emptyText: 'Belum ada data panjang trotoar terdata.' })
                : '<p class="mut empty-note">Belum ada data trotoar pada periode terpilih.</p>'}
            </div>
            <div>
              <h4 class="dash-sub">Tren per tahun</h4>
              ${svgTrotoarTrend(d.tren_tahunan)}
            </div>
          </div>
          ${tr.catatan_keterbatasan ? `<p class="mut dash-note">${esc(tr.catatan_keterbatasan)}</p>` : ''}
        </div>

        <div class="dash-grid">
          <div class="dash-col">
            <div class="card">
              <div class="card-title-row">
                <h3>Perlu Perhatian: Rusak Berat Terpanjang</h3>
                <a href="#ruas/${year}?kondisi=3">Lihat semua &rarr;</a>
              </div>
              <div class="table-wrap dash-table">
                <table>
                  <tr><th>Ruas &amp; perkerasan</th><th class="num">Panjang</th><th>Kondisi</th><th class="num">Rusak berat</th></tr>
                  ${ruas.rusak_berat_terpanjang.map((r) => damagedRoadRow(r, year)).join('')
                    || `<tr><td colspan="4" class="mut">${ruas.has_data ? 'Tidak ada ruas dengan kerusakan berat pada tahun ini.' : `Belum ada data ruas untuk tahun ${esc(year)}.`}</td></tr>`}
                </table>
              </div>
            </div>
          </div>
          <div class="dash-col">
            <div class="card">
              <h3>Tren Kegiatan</h3>
              <p class="mut card-lead">Jumlah kegiatan per tahun.</p>
              ${svgHandlingTrend(d.tren_penanganan)}
            </div>
          </div>
        </div>

        <p class="dash-source"><b>Sumber data:</b> ${esc(d.sumber_data.ringkasan)} ${esc(d.sumber_data.catatan_riwayat)}</p>`;

      bindSvgTooltips(container);
    } catch (error) {
      const heroText = $('#dash-hero-text');
      if (heroText) heroText.textContent = 'Ringkasan belum dapat dimuat.';
      container.innerHTML = `
        <div class="card">
          <h3>Gagal Memuat Dashboard</h3>
          <p class="err" style="text-align:left">${esc(formatApiError(error))}</p>
          <div class="acts"><button type="button" id="dash-retry">Muat Ulang</button></div>
        </div>`;
      $('#dash-retry')?.addEventListener('click', renderBody);
    }
  };

  await renderBody();
}
