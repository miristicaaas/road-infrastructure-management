import { request } from '../../core/http.js';

export const listTrotoar = async (tahun = null) => (
  await request('GET', tahun ? `/trotoar?tahun=${encodeURIComponent(tahun)}` : '/trotoar')
).data;
export const getTrotoar = async (year, no) => (await request('GET', `/trotoar/${year}/${no}`)).data;
export const createTrotoar = (data) => request('POST', '/trotoar', data);
export const updateTrotoar = (year, no, data) => request('PUT', `/trotoar/${year}/${no}`, data);
export const deleteTrotoar = (year, no) => request('DELETE', `/trotoar/${year}/${no}`);
