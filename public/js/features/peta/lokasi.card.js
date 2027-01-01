import { $, esc } from '../../core/dom.js';
import { addBaseLayers, createMap, loadLeaflet } from '../../core/leaflet.js';
import { hasCoord, resolveMapUrl } from '../../core/maps.js';
import { isAdmin } from '../../core/session.js';

function lokasiAssetCard(item, { queryLabel, emptyText, ariaLabel, editHref = '' }) {
  const url = resolveMapUrl(item, queryLabel);
  if (!hasCoord(item)) {
    return `<div class="card"><h3>Lokasi di Peta</h3>
      <div class="kv"><span>Koordinat (Lintang, Bujur)</span><b>Belum diisi</b></div>
      ${item.maps_url ? `<div class="kv"><span>Tautan peta manual</span><b>${esc(item.maps_url)}</b></div>` : ''}
      <p class="mut">${esc(emptyText)}</p>
      <div class="acts" style="margin-bottom:0">
        <a class="btn w" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Cari di Google Maps</a>
        ${isAdmin() && editHref ? `<a class="btn" href="#${esc(editHref)}">Isi Koordinat</a>` : ''}
      </div></div>`;
  }
  const text = `${item.lat.toFixed(6)}, ${item.lng.toFixed(6)}`;
  return `<div class="card"><h3>Lokasi di Peta</h3><div class="g2"><div>
    <div class="kv"><span>Koordinat</span><b>${text}</b></div>
    ${item.maps_url ? `<div class="kv"><span>Tautan peta</span><b>${esc(item.maps_url)}</b></div>` : ''}
    <div class="acts">
      <a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>
      <a class="btn w" href="https://www.google.com/maps/dir/?api=1&destination=${item.lat},${item.lng}" target="_blank" rel="noopener noreferrer">Petunjuk arah</a>
      <button type="button" class="w" data-copy="${text}">Salin koordinat</button>
    </div></div><div id="mm" class="mm" role="img" aria-label="${esc(ariaLabel)}"></div></div></div>`;
}

/** Kartu lokasi jembatan: koordinat, tautan peta, dan peta mini. */
export const lokasiJembatanCard = (j, year = null) => lokasiAssetCard(j, {
  queryLabel: `Jembatan ${j.nama}, ${j.kecamatan}`,
  emptyText: 'Koordinat jembatan ini belum diisi.',
  ariaLabel: 'Peta lokasi jembatan',
  editHref: year ? `jbt/${year}/${j.no}/edit` : '',
});

/** Kartu lokasi ruas jalan: koordinat, tautan peta, dan peta mini (seragam dengan jembatan). */
export const lokasiRuasCard = (r, year = null) => lokasiAssetCard(r, {
  queryLabel: `${r.nama}, ${r.kecamatan}`,
  emptyText: 'Koordinat ruas jalan ini belum diisi.',
  ariaLabel: 'Peta lokasi ruas jalan',
  editHref: year ? `ruas/${year}/${r.id}/edit` : '',
});

export async function initMiniMap(item, color = '#d32f2f') {
  if (!hasCoord(item)) return;
  const element = $('#mm');
  if (!element) return;

  let initialized = false;
  let map = null;

  const setup = async () => {
    if (initialized) {
      if (map) {
        setTimeout(() => {
          map.invalidateSize();
          map.setView([item.lat, item.lng], 16);
        }, 40);
      }
      return;
    }
    initialized = true;
    try {
      const L = await loadLeaflet();
      map = createMap(L, element, { scrollWheelZoom: false }).setView([item.lat, item.lng], 16);
      addBaseLayers(L, map);
      L.circleMarker([item.lat, item.lng], { radius: 9, color: '#fff', weight: 3, fillColor: color, fillOpacity: 1 }).addTo(map);
    } catch {
      element.innerHTML = '<p class="mut" style="padding:14px">Peta tidak dapat dimuat. Gunakan tombol Buka di Google Maps.</p>';
    }
  };

  // Jika berada dalam tab tersembunyi, inisialisasi / segarkan ukuran saat tab Peta dibuka.
  const tabBtn = document.querySelector('[data-tab-btn="peta"]');
  if (tabBtn) {
    tabBtn.addEventListener('click', () => { setTimeout(setup, 20); });
  }
  const panel = element.closest('[data-tab-panel]');
  if (!panel || !panel.hidden) {
    await setup();
  }
}
