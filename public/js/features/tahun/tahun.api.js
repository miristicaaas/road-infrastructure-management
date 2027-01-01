import { request } from '../../core/http.js';

export const listTahun = () => request('GET', '/tahun');
export const createTahun = (payload) => request('POST', '/tahun', payload).then((r) => r.data);
export const setTahunLock = (year, terkunci) => request('POST', `/tahun/${Number(year)}/kunci`, { terkunci }).then((r) => r.data);
export const lockPastTahun = () => request('POST', '/tahun/kunci-lewat', {});
export const purgeTahunData = (year, payload) => request('POST', `/tahun/${Number(year)}/hapus-data`, payload);
