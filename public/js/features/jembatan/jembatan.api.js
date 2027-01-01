import { request } from '../../core/http.js';
import { getActiveYear } from '../../core/year.js';

const path = (no, year) => `/jembatan/${encodeURIComponent(no)}?tahun=${year}`;

export const listJembatan = async (year = getActiveYear()) => (await request('GET', `/jembatan?tahun=${year}`)).data;
export const getJembatan = async (no, year = getActiveYear()) => (await request('GET', path(no, year))).data;
export const createJembatan = (data) => request('POST', '/jembatan', data);
export const updateJembatan = (no, data, year = getActiveYear()) => request('PUT', path(no, year), data);
export const deleteJembatan = (no, year = getActiveYear()) => request('DELETE', path(no, year));
