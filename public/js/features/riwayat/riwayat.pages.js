import { isAdmin } from '../../core/session.js';
import { riwayatFormView } from './riwayat.form.js';
import { riwayatReportView } from './riwayat.report.js';
import { riwayatView } from './riwayat.view.js';

/** #riw | #riw/laporan | #riw/laporan/{id} | #riw/new | #riw/new/{objek}/{ref}/{tahun?} | #riw/edit/{id} */
export async function riwayatPage([action, a, b, c], query = new URLSearchParams()) {
  if (action === 'laporan') {
    const id = a && /^\d+$/.test(a) ? Number(a) : null;
    return riwayatReportView({ id, query });
  }
  if (action === 'new' || action === 'edit') {
    if (!isAdmin()) {
      alert('Hanya Admin yang dapat mengubah data.');
      location.hash = 'riw';
      return;
    }
    return action === 'edit'
      ? riwayatFormView({ id: Number(a) })
      : riwayatFormView({ objek: a || 'ruas', ref: b || '', tahun: c ? Number(c) : null });
  }
  return riwayatView();
}
