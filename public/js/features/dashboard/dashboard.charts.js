import { KONDISI, KONDISI_WARNA } from '../../core/constants.js';
import { esc } from '../../core/dom.js';
import { fmt, rupiah } from '../../core/format.js';

/**
 * Grafik SVG buatan sendiri tanpa pustaka luar (kompatibel CSP).
 * Setiap elemen interaktif memakai data-tip (tooltip) dan opsional data-go (navigasi).
 */

/** 1. Perkembangan kondisi ruas jalan antartahun (stacked vertical bar SVG). */
export function svgConditionStackedTrend(trenTahunan) {
  if (!trenTahunan.length) return '<p class="mut">Belum ada tahun terdaftar.</p>';

  const w = 560;
  const h = 230;
  const pad = { top: 20, right: 16, bottom: 36, left: 48 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const maxKm = Math.max(1, ...trenTahunan.map((t) => t.ruas.total_km));
  const step = plotW / trenTahunan.length;
  const barW = Math.min(54, Math.max(18, step * 0.56));

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const y = pad.top + plotH * (1 - ratio);
    const val = maxKm * ratio;
    return `
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${w - pad.right}" y2="${y.toFixed(1)}" stroke="#e4e8ef" stroke-width="1"/>
      <text x="${pad.left - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#5f6b7a">${esc(fmt(val, 0))}</text>`;
  }).join('');

  const bars = trenTahunan.map((t, idx) => {
    const cx = pad.left + step * idx + step / 2;
    const x = cx - barW / 2;
    const labelY = h - 14;

    if (!t.ruas.has_data) {
      return `
        <g data-go="ruas/${t.tahun}" tabindex="0" class="svg-click">
          <rect x="${x.toFixed(1)}" y="${(pad.top + plotH - 6).toFixed(1)}" width="${barW.toFixed(1)}" height="6" rx="2" fill="#d9dee6"
            data-tip="Tahun ${t.tahun}: Belum ada data ruas jalan"/>
          <text x="${cx.toFixed(1)}" y="${(pad.top + plotH - 12).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#7a8699">Kosong</text>
          <text x="${cx.toFixed(1)}" y="${labelY}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#15305a">${t.tahun}</text>
        </g>`;
    }

    let accY = pad.top + plotH;
    const segs = t.ruas.kondisi_km.map((km, ki) => {
      if (km <= 0) return '';
      const segH = (km / maxKm) * plotH;
      accY -= segH;
      const pct = t.ruas.total_km > 0 ? ((km / t.ruas.total_km) * 100).toFixed(1) : '0.0';
      return `<rect x="${x.toFixed(1)}" y="${accY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, segH).toFixed(1)}" fill="${KONDISI_WARNA[ki]}"
        data-tip="Tahun ${t.tahun} · ${KONDISI[ki]}: ${fmt(km, 2)} km (${pct}%)"/>`;
    }).join('');

    return `
      <g data-go="ruas/${t.tahun}" tabindex="0" class="svg-click">
        ${segs}
        <text x="${cx.toFixed(1)}" y="${Math.max(12, accY - 5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="#15305a">${esc(fmt(t.ruas.total_km, 1))} km</text>
        <text x="${cx.toFixed(1)}" y="${labelY}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#15305a">${t.tahun}</text>
      </g>`;
  }).join('');

  const legend = KONDISI.map((label, i) => `<span><i style="background:${KONDISI_WARNA[i]}"></i>${esc(label)}</span>`).join('');
  return `
    <div class="svg-wrap">
      <svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="Grafik perkembangan kondisi ruas jalan per tahun">
        ${gridLines}${bars}
      </svg>
    </div>
    <div class="chart-legend">${legend}</div>`;
}

/** 2. Perbandingan tahunan: tahun aktif vs tahun pembanding (grouped bar SVG). */
export function svgYearlyComparison(data) {
  const active = data.tahun_aktif;
  const comp = data.pembanding;
  if (!comp) {
    return '<p class="mut">Pilih tahun pembanding pada filter periode untuk melihat perbandingan antartahun.</p>';
  }

  const metrics = [
    {
      label: 'Mantap Ruas (%)',
      a: data.ruas.has_data ? data.ruas.mantap_pct : null,
      b: comp.ruas.has_data ? comp.ruas.mantap_pct : null,
      unit: '%',
      max: 100,
    },
    {
      label: 'Jumlah Jembatan',
      a: data.jembatan.has_data ? data.jembatan.jumlah : null,
      b: comp.jembatan.has_data ? comp.jembatan.jumlah : null,
      unit: ' unit',
      max: Math.max(1, data.jembatan.jumlah, comp.jembatan?.jumlah ?? 0),
    },
    {
      label: 'Jumlah Trotoar',
      a: data.trotoar.has_data ? data.trotoar.jumlah : null,
      b: comp.trotoar?.has_data ? comp.trotoar.jumlah : null,
      unit: ' keg.',
      max: Math.max(1, data.trotoar.jumlah, comp.trotoar?.jumlah ?? 0),
    },
  ];

  const w = 520;
  const h = 210;
  const pad = { top: 24, right: 16, bottom: 38, left: 20 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const groupW = plotW / metrics.length;
  const barW = Math.min(38, groupW * 0.28);

  const groups = metrics.map((m, idx) => {
    const cx = pad.left + groupW * idx + groupW / 2;
    const xB = cx - barW - 4;
    const xA = cx + 4;
    const hB = m.b === null ? 0 : (m.b / m.max) * plotH;
    const hA = m.a === null ? 0 : (m.a / m.max) * plotH;
    const yB = pad.top + plotH - hB;
    const yA = pad.top + plotH - hA;

    const tipB = m.b === null ? `${m.label} (${comp.tahun}): Belum ada data` : `${m.label} (${comp.tahun}): ${fmt(m.b, 1)}${m.unit}`;
    const tipA = m.a === null ? `${m.label} (${active}): Belum ada data` : `${m.label} (${active}): ${fmt(m.a, 1)}${m.unit}`;

    return `
      <g>
        <rect x="${xB.toFixed(1)}" y="${(m.b === null ? pad.top + plotH - 4 : yB).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, hB).toFixed(1)}" rx="3" fill="${m.b === null ? '#d9dee6' : '#c8b78a'}" data-tip="${esc(tipB)}"/>
        <text x="${(xB + barW / 2).toFixed(1)}" y="${Math.max(12, yB - 5).toFixed(1)}" text-anchor="middle" font-size="10" fill="#5f6b7a">${m.b === null ? '—' : esc(fmt(m.b, m.unit === '%' ? 1 : 0))}</text>
        <rect x="${xA.toFixed(1)}" y="${(m.a === null ? pad.top + plotH - 4 : yA).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, hA).toFixed(1)}" rx="3" fill="${m.a === null ? '#d9dee6' : '#13284a'}" data-tip="${esc(tipA)}"/>
        <text x="${(xA + barW / 2).toFixed(1)}" y="${Math.max(12, yA - 5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#15305a">${m.a === null ? '—' : esc(fmt(m.a, m.unit === '%' ? 1 : 0))}</text>
        <text x="${cx.toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="11" font-weight="600" fill="#27303d">${esc(m.label)}</text>
      </g>`;
  }).join('');

  return `
    <div class="svg-wrap">
      <svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="Perbandingan tahun ${active} terhadap ${comp.tahun}">
        <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${w - pad.right}" y2="${pad.top + plotH}" stroke="#cfd6e2" stroke-width="1"/>
        ${groups}
      </svg>
    </div>
    <div class="chart-legend">
      <span><i style="background:#c8b78a"></i>Pembanding (${comp.tahun})</span>
      <span><i style="background:#13284a"></i>Tahun Aktif (${active})</span>
    </div>`;
}

/**
 * Gauge cincin untuk satu persentase (mis. kondisi mantap ruas).
 * Warna mengikuti tema: busur emas di atas lintasan transparan (untuk latar gelap).
 */
export function svgGauge(pct, { label = '', sub = '' } = {}) {
  const value = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = 62;
  const c = 2 * Math.PI * r;
  const arc = (value / 100) * c;
  return `
    <svg viewBox="0 0 160 160" class="gauge-svg" role="img" aria-label="${esc(label)} ${esc(fmt(value, 1))} persen">
      <circle cx="80" cy="80" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="10"/>
      <circle cx="80" cy="80" r="${r}" fill="none" stroke="#d6bc7c" stroke-width="10" stroke-linecap="round"
        stroke-dasharray="${arc.toFixed(2)} ${(c - arc).toFixed(2)}" transform="rotate(-90 80 80)"/>
      <text x="80" y="80" text-anchor="middle" class="gauge-value">${esc(fmt(value, 1))}<tspan class="gauge-unit" dx="2">%</tspan></text>
      <text x="80" y="102" text-anchor="middle" class="gauge-label">${esc(label)}</text>
    </svg>
    ${sub ? `<p class="gauge-sub">${sub}</p>` : ''}`;
}

/** 3. Grafik donat SVG untuk distribusi kondisi (klik segmen/legenda untuk membuka filter). */
export function svgConditionDonut(segments, centerValue, centerLabel) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) {
    return '<p class="mut">Belum ada data pada periode ini.</p>';
  }

  const r = 64;
  const cx = 86;
  const cy = 86;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const arcs = segments.map((s) => {
    if (s.value <= 0) return '';
    const frac = s.value / total;
    const len = frac * circumference;
    const pct = (frac * 100).toFixed(1);
    const goAttr = s.go ? `data-go="${esc(s.go)}" tabindex="0" class="svg-click"` : '';
    const svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="24"
      stroke-dasharray="${len.toFixed(2)} ${(circumference - len).toFixed(2)}"
      stroke-dashoffset="${(-offset).toFixed(2)}"
      transform="rotate(-90 ${cx} ${cy})"
      ${goAttr}
      data-tip="${esc(`${s.label}: ${s.display} (${pct}%)`)}"/>`;
    offset += len;
    return svg;
  }).join('');

  const legend = segments.map((s) => {
    const pct = total > 0 ? ((s.value / total) * 100).toFixed(1) : '0.0';
    const attrs = s.go ? `data-go="${esc(s.go)}" tabindex="0" class="donut-item svg-click"` : 'class="donut-item"';
    return `<div ${attrs}>
      <span><i style="background:${s.color}"></i>${esc(s.label)}</span>
      <b>${esc(s.display)} <small>(${pct}%)</small></b>
    </div>`;
  }).join('');

  return `
    <div class="donut-layout">
      <svg viewBox="0 0 172 172" class="donut-svg" role="img" aria-label="Distribusi kondisi">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#eef1f6" stroke-width="24"/>
        ${arcs}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="18" font-weight="700" fill="#15305a">${esc(centerValue)}</text>
        <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="10.5" fill="#5f6b7a">${esc(centerLabel)}</text>
      </svg>
      <div class="donut-legend">${legend}</div>
    </div>`;
}

/**
 * 4. Grafik batang horizontal (per kecamatan / kondisi jembatan / trotoar).
 * Dibangun dengan HTML + CSS (bukan SVG) agar label tetap terbaca di layar kecil:
 * di desktop label-batang-nilai sebaris, di ponsel label & nilai di atas batang.
 */
export function svgHorizontalBars(items, { emptyText = 'Belum ada data.' } = {}) {
  if (!items.length || items.every((i) => i.value <= 0)) {
    return `<p class="mut">${esc(emptyText)}</p>`;
  }

  const maxVal = Math.max(1, ...items.map((i) => i.value));

  const rows = items.map((item) => {
    const pct = item.value > 0 ? Math.max(1.5, (item.value / maxVal) * 100) : 0;
    const goAttr = item.go ? `data-go="${esc(item.go)}" tabindex="0"` : '';
    return `
      <div class="hbar${item.go ? ' svg-click' : ''}" role="listitem" ${goAttr} data-tip="${esc(item.tip || `${item.label}: ${item.display}`)}">
        <span class="hbar-label">${esc(item.label)}</span>
        <span class="hbar-track" aria-hidden="true"><span class="hbar-fill" style="width:${pct.toFixed(1)}%;background:${esc(item.color || '#1f3d6b')}"></span></span>
        <span class="hbar-value">${esc(item.display)}</span>
      </div>`;
  }).join('');

  return `<div class="hbar-list" role="list">${rows}</div>`;
}

/** 5. Tren trotoar per tahun (panjang terdata & jumlah kegiatan, tanpa nilai/pelaksana). */
export function svgTrotoarTrend(trenTahunan) {
  const valid = trenTahunan.filter((t) => t.trotoar.has_data);
  if (!valid.length) return '<p class="mut">Belum ada data trotoar pada periode terpilih.</p>';

  const w = 520;
  const h = 210;
  const pad = { top: 24, right: 16, bottom: 36, left: 56 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const maxM = Math.max(1, ...valid.map((t) => t.trotoar.total_panjang_m));
  const step = plotW / valid.length;
  const barW = Math.min(48, Math.max(18, step * 0.55));

  const grid = [0, 0.5, 1].map((r) => {
    const y = pad.top + plotH * (1 - r);
    return `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${w - pad.right}" y2="${y.toFixed(1)}" stroke="#e4e8ef"/>
      <text x="${pad.left - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#5f6b7a">${esc(fmt(maxM * r, 0))} m</text>`;
  }).join('');

  const bars = valid.map((t, i) => {
    const cx = pad.left + step * i + step / 2;
    const x = cx - barW / 2;
    const bh = (t.trotoar.total_panjang_m / maxM) * plotH;
    const y = pad.top + plotH - bh;
    const tip = `Tahun ${t.tahun}: ${t.trotoar.jumlah} kegiatan · total panjang terdata ${fmt(t.trotoar.total_panjang_m, 1)} m`;
    return `
      <g data-go="trotoar/${t.tahun}" tabindex="0" class="svg-click">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, bh).toFixed(1)}" rx="3" fill="#4a6f94" data-tip="${esc(tip)}"/>
        <text x="${cx.toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="#15305a">${t.trotoar.jumlah} keg.</text>
        <text x="${cx.toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#15305a">${t.tahun}</text>
      </g>`;
  }).join('');

  return `<div class="svg-wrap"><svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="Tren trotoar per tahun">${grid}${bars}</svg></div>`;
}

/** 6. Tren kegiatan (jumlah & total nilai kegiatan per tahun). */
export function svgHandlingTrend(trenPenanganan) {
  if (!trenPenanganan.length) return '<p class="mut">Belum ada catatan kegiatan pada periode ini.</p>';

  const w = 540;
  const h = 220;
  const pad = { top: 24, right: 16, bottom: 38, left: 44 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const maxCount = Math.max(1, ...trenPenanganan.map((r) => r.jumlah));
  const step = plotW / trenPenanganan.length;
  const barW = Math.min(48, Math.max(18, step * 0.54));

  const grid = [0, 0.5, 1].map((r) => {
    const y = pad.top + plotH * (1 - r);
    return `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${w - pad.right}" y2="${y.toFixed(1)}" stroke="#e4e8ef"/>
      <text x="${pad.left - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#5f6b7a">${Math.round(maxCount * r)}</text>`;
  }).join('');

  const bars = trenPenanganan.map((r, i) => {
    const cx = pad.left + step * i + step / 2;
    const x = cx - barW / 2;
    const bh = (r.jumlah / maxCount) * plotH;
    const y = pad.top + plotH - bh;
    const tip = `Tahun ${r.tahun}: ${r.jumlah} kegiatan (Ruas ${r.ruas}, Jembatan ${r.jbt}, Trotoar ${r.trotoar}) · ${fmt(r.panjang_km, 2)} km · Nilai ${rupiah(r.total_nilai)}`;
    return `
      <g data-go="riw" tabindex="0" class="svg-click">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, bh).toFixed(1)}" rx="3" fill="#b08d3c" data-tip="${esc(tip)}"/>
        <text x="${cx.toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="#15305a">${r.jumlah}</text>
        <text x="${cx.toFixed(1)}" y="${h - 14}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#15305a">${r.tahun}</text>
      </g>`;
  }).join('');

  const totalKegiatan = trenPenanganan.reduce((s, r) => s + r.jumlah, 0);
  const totalNilai = trenPenanganan.reduce((s, r) => s + r.total_nilai, 0);

  return `
    <div class="svg-wrap"><svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="Tren kegiatan per tahun">${grid}${bars}</svg></div>
    <p class="mut">Total ${totalKegiatan} kegiatan tercatat · total nilai kegiatan ${rupiah(totalNilai)}.</p>`;
}

/** Menghubungkan tooltip melayang saat kursor/fokus menyentuh elemen grafik [data-tip]. */
export function bindSvgTooltips(root = document) {
  let tip = document.getElementById('svg-tooltip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'svg-tooltip';
    tip.className = 'svg-tooltip';
    tip.hidden = true;
    document.body.appendChild(tip);
  }

  const show = (target, x, y) => {
    const text = target.getAttribute('data-tip');
    if (!text) return;
    tip.textContent = text;
    tip.hidden = false;
    const left = Math.min(window.innerWidth - tip.offsetWidth - 12, Math.max(12, x + 12));
    const top = Math.max(12, y - tip.offsetHeight - 12);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  };

  const hide = () => { tip.hidden = true; };

  root.addEventListener('pointermove', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (target) show(target, event.clientX, event.clientY);
    else hide();
  });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusin', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (!target) return;
    const rect = target.getBoundingClientRect();
    show(target, rect.left + rect.width / 2, rect.top);
  });
  root.addEventListener('focusout', hide);
}
