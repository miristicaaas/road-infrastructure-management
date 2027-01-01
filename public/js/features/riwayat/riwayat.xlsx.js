import { IMPORT_MAX_ROWS, downloadTableXlsx, readTableXlsx } from '../../core/xlsx/table.js';
import { IO_SCHEMA, RIWAYAT_COLUMNS } from '../io/io.schema.js';

export async function readRiwayatXlsx(file, opts = {}) {
  const parsed = await readTableXlsx(file, IO_SCHEMA.riwayat, opts);
  const rows = parsed.rows.map((item) => ({
    ...item,
    id: String(item.id ?? '').trim() || null,
    kondisi_sebelum: String(item.kondisi_sebelum ?? '').trim() || null,
    kondisi_sesudah: String(item.kondisi_sesudah ?? '').trim() || null,
  }));
  return { ...parsed, rows };
}

export function downloadRiwayatXlsx(items) {
  downloadTableXlsx('kegiatan', 'Kegiatan', RIWAYAT_COLUMNS, items);
}
