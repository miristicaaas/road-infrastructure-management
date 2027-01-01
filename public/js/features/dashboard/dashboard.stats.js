import { KECAMATAN, KONDISI } from '../../core/constants.js';

const sum = (values) => values.reduce((a, b) => a + b, 0);
const worstCode = (j) => Math.max(...j.kondisi);

/** Menghitung seluruh angka ringkasan dashboard dari daftar ruas dan jembatan. */
export function buildDashboard(ruas, jembatan) {
  const totalKm = sum(ruas.map((r) => r.panjang));
  const kondisiKm = KONDISI.map((_, i) => sum(ruas.map((r) => r.kondisi[i] || 0)));
  const ruasPerKondisi = KONDISI.map((_, i) => ruas.filter((r) => r.kondisi[i] > 0).length);
  const bridgeCodes = jembatan.map(worstCode);

  const roadByKecamatan = KECAMATAN.map((nama) => {
    const rows = ruas.filter((r) => r.kecamatan === nama);
    return { nama, panjang: sum(rows.map((r) => r.panjang)), jumlah: rows.length };
  }).sort((a, b) => b.panjang - a.panjang);

  const bridgeByKecamatan = KECAMATAN
    .map((nama) => ({ nama, jumlah: jembatan.filter((j) => j.kecamatan === nama).length }))
    .sort((a, b) => b.jumlah - a.jumlah);

  return {
    totalKm,
    kondisiKm,
    ruasPerKondisi,
    mantapKm: kondisiKm[0] + kondisiKm[1],
    jembatanBaik: bridgeCodes.filter((code) => code === 0).length,
    jembatanSedang: bridgeCodes.filter((code) => code === 1 || code === 2).length,
    bridgeCounts: Array.from({ length: 6 }, (_, code) => bridgeCodes.filter((value) => value === code).length),
    roadByKecamatan,
    bridgeByKecamatan,
    rusakBeratTerpanjang: ruas.filter((r) => r.kondisi[3] > 0).sort((a, b) => b.kondisi[3] - a.kondisi[3]).slice(0, 5),
  };
}
