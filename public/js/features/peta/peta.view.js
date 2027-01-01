import { KECAMATAN, KONDISI, KONDISI_WARNA } from '../../core/constants.js';
import { $, esc } from '../../core/dom.js';
import { dominantKondisi, fmt, kondisiJembatanPill, kondisiPill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { addBaseLayers, createMap, loadLeaflet } from '../../core/leaflet.js';
import { ambilLokasi, hasCoord, resolveMapUrl } from '../../core/maps.js';
import { getActiveYear, loadYears, resolveYearParam, setActiveYear } from '../../core/year.js';
import { listJembatan } from '../jembatan/jembatan.api.js';
import { listRuas } from '../ruas/ruas.api.js';
import { WILAYAH } from '../../core/wilayah.js';

const kondisiOfBridge = (jembatan) => Math.max(...jembatan.kondisi);
const bridgeBucket = (q) => (q >= 4 ? 3 : q === 3 ? 2 : q >= 1 ? 1 : 0);
const BRIDGE_LEGEND = [
  ['0 - Baik', KONDISI_WARNA[0]],
  ['1–2 - Sedang', KONDISI_WARNA[1]],
  ['3 - Rusak Ringan', KONDISI_WARNA[2]],
  ['4–5 - Rusak Berat / Runtuh', KONDISI_WARNA[3]],
];

function bridgePopup(x, q, year) {
  const gmaps = resolveMapUrl({ lat: x.lat, lng: x.lng }, x.nama);
  return `<b>Jembatan · ${esc(x.nama)}</b><br>${esc(x.no)}
    <br>${esc(x.kecamatan)}<br>${kondisiJembatanPill(q)}
    <br><a href="#jbt/${year}/${esc(x.no)}">Detail</a> &middot;
    <a href="${esc(gmaps)}" target="_blank" rel="noopener noreferrer">Google Maps</a>`;
}

function roadPopup(r, q, year) {
  const gmaps = resolveMapUrl({ lat: r.lat, lng: r.lng }, r.nama);
  return `<b>Ruas Jalan · ${esc(r.nama)}</b><br>No. ${r.id} · ${fmt(r.panjang)} km
    <br>${esc(r.kecamatan)}<br>${kondisiPill(q)}
    <br><a href="#ruas/${year}/${r.id}">Detail</a> &middot;
    <a href="${esc(gmaps)}" target="_blank" rel="noopener noreferrer">Google Maps</a>`;
}

/**
 * Mengelompokkan marker yang berdekatan secara ringan (grid piksel)
 * tanpa pustaka eksternal agar tampilan peta tetap bersih dan patuh CSP.
 */
function clusterItems(map, items, cellPx = 46) {
  const buckets = new Map();
  for (const item of items) {
    const pt = map.latLngToLayerPoint([item.lat, item.lng]);
    const key = `${Math.floor(pt.x / cellPx)}:${Math.floor(pt.y / cellPx)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }
  return [...buckets.values()];
}

export async function petaView(params = []) {
  const { years } = await loadYears();
  const year = resolveYearParam(params[0], years) ?? getActiveYear();
  setActiveYear(year);

  const [ruasAll, jbtAll] = await Promise.all([listRuas(year), listJembatan(year)]);
  const roads = ruasAll.filter(hasCoord);
  const bridges = jbtAll.filter(hasCoord);

  page('peta', 'Peta Infrastruktur', `Tahun ${year} · Ruas jalan & jembatan yang memiliki koordinat`, `
    <div class="bar list-filter list-filter-year no-print">
      <select id="py" aria-label="Pilih tahun data">${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>Tahun ${y}</option>`).join('')}</select>
      <select id="pa" aria-label="Jenis aset">
        <option value="">Semua aset (Ruas &amp; Jembatan)</option>
        <option value="ruas">Ruas Jalan saja</option>
        <option value="jbt">Jembatan saja</option>
      </select>
      <select id="pk" aria-label="Kecamatan"><option value="">Semua kecamatan</option>${KECAMATAN.map((k) => `<option>${esc(k)}</option>`).join('')}</select>
      <select id="pc" aria-label="Kondisi">
        <option value="">Semua kondisi</option>
        <option value="0">Baik (0)</option>
        <option value="1">Sedang / Rusak Ringan (1–2)</option>
        <option value="2">Rusak Ringan (2 / 3)</option>
        <option value="3">Rusak Berat / Runtuh (3 / 4–5)</option>
      </select>
      <label class="check-row" style="margin:0;white-space:nowrap">
        <input type="checkbox" id="p-cluster">
        <span>Kelompokkan titik berdekatan</span>
      </label>
      <button class="w" id="btn-me">Lokasi saya</button>
    </div>
    <div class="card pmap"><div id="pm" role="region" aria-label="Peta Ruas dan Jembatan"></div>
      <div class="leg">
        <span><b>Ruas (kotak):</b></span>
        ${KONDISI.map((k, i) => `<span><i style="background:${KONDISI_WARNA[i]};border-radius:2px"></i>${esc(k)}</span>`).join('')}
        <span><b>· Jembatan (lingkaran):</b></span>
        ${BRIDGE_LEGEND.map(([label, color]) => `<span><i style="background:${color}"></i>${esc(label)}</span>`).join('')}
        <span id="pn" class="mut"></span>
      </div>
    </div>`);

  $('#py').addEventListener('change', (event) => { location.hash = `peta/${event.target.value}`; });

  let L;
  try {
    L = await loadLeaflet();
  } catch {
    $('#pm').innerHTML = '<p class="mut" style="padding:18px">Peta tidak dapat dimuat. Data tetap tersedia pada menu Ruas Jalan dan Jembatan.</p>';
    return;
  }
  const map = createMap(L, $('#pm'), { preferCanvas: true }).setView(WILAYAH.pusat_peta, WILAYAH.zoom_peta);
  addBaseLayers(L, map);
  const layer = L.layerGroup().addTo(map);

  let fittedOnce = false;
  const drawMarkers = (fit = false) => {
    layer.clearLayers();
    const assetType = $('#pa').value;
    const kecamatan = $('#pk').value;
    const kondisi = $('#pc').value;

    const visibleItems = [];
    if (assetType === '' || assetType === 'ruas') {
      for (const r of roads) {
        if (kecamatan && r.kecamatan !== kecamatan) continue;
        const q = dominantKondisi(r.kondisi);
        if (kondisi !== '' && q !== Number(kondisi)) continue;
        visibleItems.push({ kind: 'ruas', item: r, q, bucket: q, lat: Number(r.lat), lng: Number(r.lng) });
      }
    }
    if (assetType === '' || assetType === 'jbt') {
      for (const j of bridges) {
        if (kecamatan && j.kecamatan !== kecamatan) continue;
        const q = kondisiOfBridge(j);
        const bucket = bridgeBucket(q);
        if (kondisi !== '' && bucket !== Number(kondisi)) continue;
        visibleItems.push({ kind: 'jbt', item: j, q, bucket, lat: Number(j.lat), lng: Number(j.lng) });
      }
    }

    const useCluster = Boolean($('#p-cluster')?.checked) && map.getZoom() < 15;
    const groups = useCluster ? clusterItems(map, visibleItems, 44) : visibleItems.map((x) => [x]);

    for (const group of groups) {
      if (group.length > 1) {
        const avgLat = group.reduce((s, g) => s + g.lat, 0) / group.length;
        const avgLng = group.reduce((s, g) => s + g.lng, 0) / group.length;
        const icon = L.divIcon({
          className: 'map-cluster-icon',
          html: `<span>${group.length}</span>`,
          iconSize: [32, 32],
        });
        L.marker([avgLat, avgLng], { icon })
          .on('click', () => map.setView([avgLat, avgLng], Math.min(16, map.getZoom() + 2)))
          .addTo(layer);
        continue;
      }

      const entry = group[0];
      if (entry.kind === 'ruas') {
        const icon = L.divIcon({
          className: 'map-road-pin',
          html: `<i style="background:${KONDISI_WARNA[entry.bucket]}"></i>`,
          iconSize: [14, 14],
        });
        L.marker([entry.lat, entry.lng], { icon })
          .bindTooltip(`${entry.item.nama} (No. ${entry.item.id})`, { direction: 'top', offset: [0, -6] })
          .bindPopup(roadPopup(entry.item, entry.q, year))
          .addTo(layer);
      } else {
        L.circleMarker([entry.lat, entry.lng], {
          radius: 7,
          color: '#fff',
          weight: 2,
          fillColor: KONDISI_WARNA[entry.bucket],
          fillOpacity: 0.95,
        })
          .bindTooltip(`${entry.item.nama} (${entry.item.no})`, { direction: 'top', offset: [0, -6] })
          .bindPopup(bridgePopup(entry.item, entry.q, year))
          .addTo(layer);
      }
    }

    const missingBridgeCoords = jbtAll.length - bridges.length;
    const missingNote = missingBridgeCoords > 0 ? ` · ${missingBridgeCoords} jembatan belum berkoordinat` : '';
    $('#pn').textContent = `${visibleItems.length} titik ditampilkan (${roads.length}/${ruasAll.length} ruas, ${bridges.length}/${jbtAll.length} jembatan berkoordinat${missingNote})`;
    const meta = $('#app header .hh small');
    if (meta) {
      meta.textContent = `Tahun ${year} · ${roads.length}/${ruasAll.length} ruas & ${bridges.length}/${jbtAll.length} jembatan berkoordinat`;
    }
    if (fit && visibleItems.length && !fittedOnce) {
      fittedOnce = true;
      map.fitBounds(visibleItems.map((v) => [v.lat, v.lng]), { padding: [30, 30], maxZoom: 15 });
    }
  };

  map.on('zoomend', () => {
    if ($('#p-cluster')?.checked) drawMarkers(false);
  });
  $('#p-cluster')?.addEventListener('change', () => drawMarkers(false));
  ['pa', 'pk', 'pc'].forEach((id) => $('#' + id).addEventListener('change', () => {
    fittedOnce = false;
    drawMarkers(true);
  }));
  $('#btn-me').addEventListener('click', () => ambilLokasi((coords) => {
    L.circleMarker([coords.latitude, coords.longitude], { radius: 8, color: '#fff', weight: 3, fillColor: '#1e4e8c', fillOpacity: 1 })
      .addTo(map).bindPopup('Lokasi Anda').openPopup();
    map.setView([coords.latitude, coords.longitude], 15);
  }));
  drawMarkers(true);
}
