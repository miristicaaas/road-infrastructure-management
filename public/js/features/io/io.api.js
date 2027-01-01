import { request } from '../../core/http.js';

export const importData = (type, rows, columns = null, tahun = null, { dryRun = false } = {}) => {
  const payload = { rows };
  if (Array.isArray(columns)) payload._columns = columns;
  if (tahun !== null && tahun !== undefined && tahun !== '') payload.tahun = Number(tahun);
  const qs = dryRun ? '?dry_run=1' : '';
  return request('POST', `/impor/${type}${qs}`, payload);
};
