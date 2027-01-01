import { isAdmin } from '../../core/session.js';
import { getActiveYear, loadYears, resolveYearParam, setActiveYear } from '../../core/year.js';
import { ruasDetailView } from './ruas.detail.js';
import { ruasFormView } from './ruas.form.js';
import { ruasView } from './ruas.view.js';

/** #ruas/{tahun} | #ruas/{tahun}/new | #ruas/{tahun}/{id} | #ruas/{tahun}/{id}/edit (rute lama tetap didukung) */
export async function ruasPage(params = [], query = new URLSearchParams()) {
  const { years } = await loadYears();
  const parsedYear = resolveYearParam(params[0], years);
  const year = parsedYear ?? getActiveYear();
  setActiveYear(year);
  const [first, second] = parsedYear !== null ? params.slice(1) : params;

  if (first === 'new' || second === 'edit') {
    if (!isAdmin()) {
      alert('Hanya Admin yang dapat mengubah data.');
      location.hash = `ruas/${year}`;
      return;
    }
    return ruasFormView(first === 'new' ? null : Number(first), year);
  }
  return first ? ruasDetailView(Number(first), year) : ruasView(year, query);
}
