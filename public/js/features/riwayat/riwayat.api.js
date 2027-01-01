import { request } from '../../core/http.js';

export const listRiwayat = async ({ objek, ref, tahun, kecamatan, jenis, q } = {}) => {
  const query = new URLSearchParams();
  if (objek) query.set('objek', objek);
  if (ref !== undefined && ref !== '') query.set('ref', ref);
  if (tahun) query.set('tahun', String(tahun));
  if (kecamatan) query.set('kecamatan', kecamatan);
  if (jenis) query.set('jenis', jenis);
  if (q) query.set('q', q);
  const suffix = query.toString() ? `?${query}` : '';
  return (await request('GET', '/riwayat' + suffix)).data;
};

export const getRiwayat = async (id) => (await request('GET', `/riwayat/${id}`)).data;

export const createRiwayat = (data) => request('POST', '/riwayat', data);

export const updateRiwayat = (id, data) => request('PUT', `/riwayat/${id}`, data);

export function uploadRiwayatFoto(id, { blob, nama, kategori, keterangan }) {
  const body = new FormData();
  body.append('foto', blob, nama);
  body.append('kategori', kategori);
  body.append('keterangan', keterangan);
  return request('POST', `/riwayat/${id}/foto`, body);
}

export const deleteRiwayat = (id) => request('DELETE', `/riwayat/${id}`);

export const importRiwayat = (items) => request('POST', '/riwayat/impor', { items });

/** Membangun URL rute Laravel Blade laporan kegiatan (siap cetak / simpan PDF). */
export function riwayatReportUrl({
  id = null,
  tahun = '',
  kecamatan = '',
  objek = '',
  jenis = '',
  q = '',
  foto = true,
  hanyaFoto = false,
  orientasi = 'portrait',
  tanggal = '',
  jabatan = '',
  namaPejabat = '',
  nip = '',
  autoprint = false,
} = {}) {
  const params = new URLSearchParams();
  if (!id) {
    if (tahun) params.set('tahun', String(tahun));
    if (kecamatan) params.set('kecamatan', kecamatan);
    if (objek) params.set('objek', objek);
    if (jenis) params.set('jenis', jenis);
    if (q) params.set('q', q);
    params.set('foto', foto ? '1' : '0');
    if (hanyaFoto) params.set('hanya_foto', '1');
    if (orientasi === 'landscape') params.set('orientasi', 'landscape');
  }
  if (tanggal) params.set('tanggal', tanggal);
  if (jabatan) params.set('jabatan', jabatan);
  if (namaPejabat) params.set('nama_pejabat', namaPejabat);
  if (nip) params.set('nip', nip);
  if (autoprint) params.set('autoprint', '1');

  const base = id ? `/laporan/pemeliharaan/${encodeURIComponent(id)}` : '/laporan/pemeliharaan';
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
