import { request } from '../../core/http.js';

export const changeOwnPassword = (payload) =>
  request('POST', '/auth/ganti-password', payload);

export const statusDuaLangkah = () => request('GET', '/auth/2fa');
export const siapkanDuaLangkah = (password) => request('POST', '/auth/2fa/siapkan', { password });
export const aktifkanDuaLangkah = (kode) => request('POST', '/auth/2fa/aktifkan', { kode });
export const matikanDuaLangkah = (password, kode) => request('POST', '/auth/2fa/matikan', { password, kode });

export function listOwnActivity(filter = {}) {
  const params = new URLSearchParams({ sendiri: '1' });
  for (const key of ['aksi', 'hasil', 'page', 'per_page']) {
    const val = filter[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      params.set(key, String(val).trim());
    }
  }
  return request('GET', `/audit?${params.toString()}`);
}
