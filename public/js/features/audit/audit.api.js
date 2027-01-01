import { request } from '../../core/http.js';

export function listAudit(filter = {}) {
  const params = new URLSearchParams();
  for (const key of ['pengguna', 'aksi', 'entitas', 'kunci', 'hasil', 'dari', 'sampai', 'page', 'per_page', 'sendiri']) {
    const val = filter[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      params.set(key, String(val).trim());
    }
  }
  const query = params.toString();
  return request('GET', `/audit${query ? `?${query}` : ''}`);
}

export const listLoginGagal = () => request('GET', '/audit/login-gagal').then((r) => r.data);

export const recordAuditExport = (jumlah) =>
  request('POST', '/audit/ekspor', { entitas: 'audit', jumlah, format: 'xlsx' });
