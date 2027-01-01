import { request } from '../../core/http.js';

const yearQuery = (year) => (year === null || year === undefined || year === ''
  ? 'master=1'
  : `tahun=${Number(year)}`);

/** Tanpa argumen mengembalikan daftar master ruas (dipakai pilihan ruas pada form lain). */
export const listRuas = async (year = null) => (await request('GET', `/ruas?${yearQuery(year)}`)).data;
export const getRuas = async (id, year = null) => (await request('GET', `/ruas/${id}?${yearQuery(year)}`)).data;
export const getRuasResponse = (id, year = null) => request('GET', `/ruas/${id}?${yearQuery(year)}`);
export const createRuas = (data) => request('POST', '/ruas', data);
export const updateRuas = (id, data, year = null) => request('PUT', `/ruas/${id}${year ? `?tahun=${Number(year)}` : ''}`, data);
export const deleteRuas = (id, year = null) => request('DELETE', `/ruas/${id}${year ? `?tahun=${Number(year)}` : ''}`);
