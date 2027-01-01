import { $ } from '../../core/dom.js';
import { fmt, kondisiPill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { isAdmin, isSuperAdmin } from '../../core/session.js';
import {
  bindDetailTabs,
  bindPrintButtons,
  confirmDialog,
  detailHeader,
  formatApiError,
  kpiRow,
  kv,
  notify,
  printButtonHtml,
  renderAuditChangeCard,
  renderDetailTabs,
} from '../../core/ui.js';
import { bindYearLockBanner, invalidateYears, isYearLocked, loadYears, yearLockBannerHtml } from '../../core/year.js';
import { listAudit } from '../audit/audit.api.js';
import { listDokumen } from '../dokumen/dokumen.api.js';
import { bindDokumenCard, dokumenCard } from '../dokumen/dokumen.card.js';
import { listRiwayat } from '../riwayat/riwayat.api.js';
import { bindRiwayatCard, riwayatCard } from '../riwayat/riwayat.card.js';
import { deleteTrotoar, getTrotoar } from './trotoar.api.js';

export async function trotoarDetailView(year, no) {
  await loadYears();
  const ref = `${year}:${no}`;
  const [t, riwayat, dokumen, auditRes] = await Promise.all([
    getTrotoar(year, no),
    listRiwayat({ objek: 'trotoar', ref }),
    listDokumen({ objek: 'trotoar', ref }),
    isSuperAdmin() ? listAudit({ entitas: 'trotoar', kunci: ref, per_page: 25 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
  ]);

  const locked = isYearLocked(t.tahun);

  const summaryHtml = `
    ${kpiRow([
      ['Tahun', String(t.tahun)],
      ['Panjang terdata', t.panjang === null ? '—' : `${fmt(t.panjang)} m`],
      ['Lebar', t.lebar || '—'],
      ['Status kondisi', kondisiPill(t.kondisi ?? 0), { raw: true }],
    ])}
    <div class="card">
      <h3>Informasi Trotoar</h3>
      ${kv('Nama jalan', t.jalan)}
      ${kv('Nomor', String(t.no))}
      ${kv('Kecamatan', t.kecamatan)}
      ${kv('Kegiatan', t.kegiatan)}
      ${kv('Status kondisi', kondisiPill(t.kondisi ?? 0), { raw: true })}
      ${kv('Panjang (m)', t.panjang === null ? '—' : `${fmt(t.panjang)} m`)}
      ${kv('Lebar', t.lebar || '—')}
      <p class="mut" style="margin-bottom:0">Catatan: nomor trotoar hanya berlaku per tahun inventaris. Nilai kontrak dan pelaksana tidak ditampilkan pada ringkasan ini.</p>
    </div>`;

  const tabs = [
    { id: 'ringkasan', label: 'Ringkasan', html: summaryHtml },
    { id: 'riwayat', label: `Kegiatan (${riwayat.length})`, html: riwayatCard('trotoar', ref, riwayat, 0, t.tahun) },
    { id: 'dokumen', label: `Dokumen & Foto (${dokumen.length})`, html: dokumenCard('trotoar', ref, dokumen) },
    { id: 'perubahan', label: 'Perubahan Data', html: renderAuditChangeCard(auditRes.data ?? [], isSuperAdmin()) },
  ];

  page('trotoar', 'Detail Trotoar', `Tahun ${t.tahun} · No. ${t.no}${locked ? ' · Terkunci' : ''}`, `
    ${yearLockBannerHtml(t.tahun)}
    <div class="top" style="margin-top:0">
      <div>${detailHeader({
        backHref: `trotoar/${t.tahun}`,
        backLabel: `Kembali ke Trotoar (${t.tahun})`,
        title: t.jalan,
        subtitle: `Tahun ${t.tahun} · No. ${t.no} · ${t.kecamatan}`,
        editHref: `trotoar/${t.tahun}/${t.no}/edit`,
        canEdit: isAdmin() && !locked,
      })}</div>
    </div>
    <div class="acts no-print" style="margin-top:0">${printButtonHtml('Cetak Detail')}</div>
    ${renderDetailTabs(tabs)}
  `);

  bindDetailTabs();
  bindPrintButtons();
  bindYearLockBanner();
  bindRiwayatCard();
  bindDokumenCard();

  $('#btn-delete')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Hapus Data Trotoar',
      message: `Hapus data trotoar "${t.jalan}" (Tahun ${t.tahun}, No. ${t.no})?`,
      detail: 'Jika trotoar masih memiliki catatan kegiatan atau dokumen terkait, penghapusan akan ditolak.',
      confirmText: 'Ya, Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteTrotoar(t.tahun, t.no);
      invalidateYears();
      notify('Data trotoar berhasil dihapus.', 'success');
      location.hash = `trotoar/${t.tahun}`;
    } catch (error) {
      notify(formatApiError(error), 'error', { duration: 7000 });
    }
  });
}
