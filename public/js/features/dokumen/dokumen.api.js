import { request } from '../../core/http.js';

export const listDokumen = async ({ objek, ref } = {}) => {
  const query = new URLSearchParams();
  if (objek) query.set('objek', objek);
  if (ref !== undefined && ref !== '') query.set('ref', ref);
  return (await request('GET', '/dokumen' + (query.toString() ? `?${query}` : ''))).data;
};
/** Kategori bawaan beserta kategori lain yang sudah dipakai dokumen. */
export const listKategoriDokumen = async () => (await request('GET', '/dokumen/kategori')).data;
export const getDokumen = async (id) => (await request('GET', `/dokumen/${id}`)).data;
/** formData berisi kolom isian dan (opsional) berkas pada kunci "berkas". */
export const createDokumen = (formData) => request('POST', '/dokumen', formData);
export const updateDokumen = (id, formData) => request('POST', `/dokumen/${id}`, formData);
export const deleteDokumen = (id) => request('DELETE', `/dokumen/${id}`);
export const berkasUrl = (id, unduh = false) => `/api/dokumen/${id}/berkas${unduh ? '?unduh=1' : ''}`;
