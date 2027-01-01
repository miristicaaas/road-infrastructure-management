import { request } from '../../core/http.js';

export function getDashboard(params = {}) {
  const qs = new URLSearchParams();
  for (const key of ['mode', 'tahun', 'pembanding', 'dari', 'sampai']) {
    const val = params[key];
    if (val !== undefined && val !== null && String(val) !== '') {
      qs.set(key, String(val));
    }
  }
  const query = qs.toString();
  return request('GET', `/dashboard${query ? `?${query}` : ''}`);
}
