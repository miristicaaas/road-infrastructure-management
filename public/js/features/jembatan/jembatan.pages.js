import { isAdmin } from '../../core/session.js';
import { getActiveYear, loadYears, resolveYearParam, setActiveYear } from '../../core/year.js';
import { jembatanDetailView } from './jembatan.detail.js';
import { jembatanFormView } from './jembatan.form.js';
import { jembatanView } from './jembatan.view.js';

/** #jbt/{tahun} | #jbt/{tahun}/new | #jbt/{tahun}/{no} | #jbt/{tahun}/{no}/edit (rute lama pakai tahun aktif) */
export async function jembatanPage(params = [], query = new URLSearchParams()) {
  const { years } = await loadYears();
  const parsedYear = resolveYearParam(params[0], years);
  const year = parsedYear ?? getActiveYear();
  setActiveYear(year);
  const [first, second] = parsedYear !== null ? params.slice(1) : params;

  if (first === 'new' || second === 'edit') {
    if (!isAdmin()) {
      alert('Hanya Admin yang dapat mengubah data.');
      location.hash = `jbt/${year}`;
      return;
    }
    return jembatanFormView(first === 'new' ? null : first, year);
  }
  return first ? jembatanDetailView(first, year) : jembatanView(year, query);
}
