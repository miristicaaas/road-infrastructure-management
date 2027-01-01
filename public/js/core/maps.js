export const searchUrl = (query) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);

const toCoord = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

export const hasCoord = (o) => o != null && Number.isFinite(toCoord(o.lat)) && Number.isFinite(toCoord(o.lng));

/** Prioritas: koordinat, lalu tautan peta (http/https), lalu pencarian berdasarkan nama. */
export function resolveMapUrl(o, fallbackQuery) {
  if (hasCoord(o)) return `https://www.google.com/maps/search/?api=1&query=${o.lat},${o.lng}`;
  if (/^https?:\/\/\S+$/i.test(o.maps_url ?? '')) return o.maps_url;
  return searchUrl(fallbackQuery);
}

/** Mengambil lokasi perangkat; bila gagal, menjelaskan sebab yang sebenarnya. */
export function ambilLokasi(berhasil) {
  if (!window.isSecureContext) {
    alert('Peramban hanya mengizinkan lokasi otomatis pada alamat HTTPS, sedangkan aplikasi ini dibuka lewat alamat jaringan kantor (http://). '
      + 'Untuk mengisi koordinat, buka Google Maps, tekan lama titiknya, lalu salin angka lintang dan bujurnya.');
    return;
  }
  if (!navigator.geolocation) {
    alert('Peramban ini tidak mendukung lokasi.');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => berhasil(coords),
    (error) => alert(error.code === error.PERMISSION_DENIED
      ? 'Izin lokasi ditolak. Izinkan akses lokasi untuk situs ini pada peramban, lalu coba lagi.'
      : 'Lokasi belum ditemukan. Pastikan layanan lokasi perangkat aktif, lalu coba lagi.'),
    { enableHighAccuracy: true, timeout: 15000 },
  );
}
