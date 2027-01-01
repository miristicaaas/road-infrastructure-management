let loading = null;
let currentMap = null;

/** Memuat Leaflet hanya saat dibutuhkan. */
export function loadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  loading ??= new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'vendor/leaflet/leaflet.css';
    const script = document.createElement('script');
    script.src = 'vendor/leaflet/leaflet.js';
    script.onload = () => resolve(window.L);
    script.onerror = () => { loading = null; reject(new Error('Leaflet gagal dimuat')); };
    document.head.append(css, script);
  });
  return loading;
}

/** Membuat peta baru; peta sebelumnya dibuang agar tidak menumpuk di memori. */
export function createMap(L, element, options = {}) {
  currentMap?.remove();
  currentMap = L.map(element, options);
  return currentMap;
}

const TILE_REFERRER = 'strict-origin-when-cross-origin';

export const tileLayer = (L) => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  referrerPolicy: TILE_REFERRER,
  attribution: '&copy; OpenStreetMap contributors',
});

/**
 * Menambahkan pilihan peta dasar (OSM, Carto Bersih, Satelit Esri) dengan kontrol pemilih layer
 * serta fallback otomatis ke Carto bila server OSM gagal memuat tile.
 */
export function addBaseLayers(L, map) {
  const osm = tileLayer(L);
  const carto = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    maxZoom: 19,
    subdomains: 'abcd',
    referrerPolicy: TILE_REFERRER,
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
  });
  const satelit = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    referrerPolicy: TILE_REFERRER,
    attribution: 'Tiles &copy; Esri',
  });

  let osmLoaded = false;
  let osmErrors = 0;
  osm.on('tileload', () => { osmLoaded = true; });
  osm.on('tileerror', () => {
    osmErrors += 1;
    if (!osmLoaded && osmErrors >= 4 && map.hasLayer(osm)) {
      map.removeLayer(osm);
      carto.addTo(map);
    }
  });

  osm.addTo(map);
  const layers = {
    'Peta Jalan (OSM)': osm,
    'Peta Bersih (Carto)': carto,
    'Satelit (Esri)': satelit,
  };
  L.control.layers(layers, null, { position: 'topright' }).addTo(map);
  return layers;
}
