/**
 * Pembuat kode QR (mode byte, koreksi galat M, versi 1-10) tanpa pustaka luar,
 * supaya kunci verifikasi dua langkah tidak pernah dikirim ke layanan lain.
 */

/** Per versi: [kata koreksi per blok, [jumlah blok, kata data per blok], ...] untuk tingkat M. */
const BLOK_M = [
  null,
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
  [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]],
];
const PENJAJAR = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const kali = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function koreksi(data, jumlah) {
  let gen = [1];
  for (let i = 0; i < jumlah; i++) {
    const baru = new Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => { baru[j] ^= g; baru[j + 1] ^= kali(g, EXP[i]); });
    gen = baru;
  }
  const sisa = [...data, ...new Array(jumlah).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const faktor = sisa[i];
    if (faktor) gen.forEach((g, j) => { sisa[i + j] ^= kali(g, faktor); });
  }
  return sisa.slice(data.length);
}

const kapasitas = (versi) => BLOK_M[versi].slice(1).reduce((n, [blok, kata]) => n + blok * kata, 0);

function susunKata(teks) {
  const byte = [...new TextEncoder().encode(teks)];
  const versi = BLOK_M.findIndex((b, v) => b && byte.length + (v < 10 ? 2 : 3) <= kapasitas(v));
  if (versi < 1) throw new Error('Teks terlalu panjang untuk kode QR.');

  let bit = '0100' + byte.length.toString(2).padStart(versi < 10 ? 8 : 16, '0') + byte.map((b) => b.toString(2).padStart(8, '0')).join('');
  const total = kapasitas(versi) * 8;
  bit += '0'.repeat(Math.min(4, total - bit.length));
  bit += '0'.repeat((8 - (bit.length % 8)) % 8);
  const kata = bit.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; kata.length < total / 8; i++) kata.push(i % 2 ? 0x11 : 0xec);

  const [jumlahKoreksi, ...grup] = BLOK_M[versi];
  const blok = [];
  let posisi = 0;
  for (const [n, panjang] of grup) {
    for (let i = 0; i < n; i++, posisi += panjang) blok.push(kata.slice(posisi, posisi + panjang));
  }
  const cek = blok.map((b) => koreksi(b, jumlahKoreksi));
  const hasil = [];
  for (let i = 0; i < Math.max(...blok.map((b) => b.length)); i++) blok.forEach((b) => { if (i < b.length) hasil.push(b[i]); });
  for (let i = 0; i < jumlahKoreksi; i++) cek.forEach((c) => hasil.push(c[i]));
  return { versi, kata: hasil };
}

const MASKER = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

const sisaBch = (nilai, generator, derajat) => {
  let sisa = nilai << derajat;
  for (let i = 31 - Math.clz32(sisa); i >= derajat; i--) if (sisa & (1 << i)) sisa ^= generator << (i - derajat);
  return (nilai << derajat) | sisa;
};

function penalti(m) {
  const n = m.length;
  let skor = 0;
  let gelap = 0;
  for (const garis of [m, m[0].map((_, c) => m.map((baris) => baris[c]))]) {
    for (const baris of garis) {
      const teks = baris.map((x) => (x ? '1' : '0')).join('');
      for (const [deret] of teks.matchAll(/0{5,}|1{5,}/g)) skor += deret.length - 2;
      for (let i = 0; i + 11 <= n; i++) if (['10111010000', '00001011101'].includes(teks.slice(i, i + 11))) skor += 40;
    }
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (m[r][c]) gelap++;
      if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) skor += 3;
    }
  }
  return skor + Math.floor(Math.abs((gelap * 20) / (n * n) - 10)) * 10;
}

/** @returns {boolean[][]} matriks modul; true berarti gelap */
export function matriksQr(teks) {
  const { versi, kata } = susunKata(teks);
  const n = versi * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const tetap = Array.from({ length: n }, () => new Array(n).fill(false));
  const pasang = (r, c, gelap) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = Boolean(gelap); tetap[r][c] = true; } };

  for (let i = 0; i < n; i++) { pasang(6, i, i % 2 === 0); pasang(i, 6, i % 2 === 0); }
  for (const [br, bc] of [[3, 3], [3, n - 4], [n - 4, 3]]) {
    for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) {
      const jarak = Math.max(Math.abs(r), Math.abs(c));
      pasang(br + r, bc + c, jarak !== 2 && jarak !== 4);
    }
  }
  const titik = PENJAJAR[versi];
  const akhir = titik[titik.length - 1];
  for (const pr of titik) for (const pc of titik) {
    if ((pr === 6 && pc === 6) || (pr === 6 && pc === akhir) || (pr === akhir && pc === 6)) continue;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) pasang(pr + r, pc + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }
  const format = (masker) => {
    const bit = sisaBch(masker, 0x537, 10) ^ 0x5412; // tingkat M = 00
    const ada = (i) => (bit >> i) & 1;
    for (let i = 0; i < 6; i++) pasang(i, 8, ada(i));
    pasang(7, 8, ada(6)); pasang(8, 8, ada(7)); pasang(8, 7, ada(8));
    for (let i = 9; i < 15; i++) pasang(8, 14 - i, ada(i));
    for (let i = 0; i < 8; i++) pasang(8, n - 1 - i, ada(i));
    for (let i = 8; i < 15; i++) pasang(n - 15 + i, 8, ada(i));
    pasang(n - 8, 8, true);
  };
  format(0);
  if (versi >= 7) {
    const bit = sisaBch(versi, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      pasang(a, b, (bit >> i) & 1); pasang(b, a, (bit >> i) & 1);
    }
  }

  let i = 0;
  for (let kanan = n - 1; kanan >= 1; kanan -= 2) {
    if (kanan === 6) kanan = 5;
    for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
      const c = kanan - j;
      const r = ((kanan + 1) & 2) === 0 ? n - 1 - v : v;
      if (!tetap[r][c] && i < kata.length * 8) { m[r][c] = Boolean((kata[i >> 3] >> (7 - (i & 7))) & 1); i++; }
    }
  }

  const balik = (masker) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!tetap[r][c] && MASKER[masker](r, c)) m[r][c] = !m[r][c]; };
  let terbaik = 0;
  let terendah = Infinity;
  for (let k = 0; k < 8; k++) {
    balik(k); format(k);
    const skor = penalti(m);
    if (skor < terendah) { terendah = skor; terbaik = k; }
    balik(k);
  }
  balik(terbaik);
  format(terbaik);
  return m;
}

/** SVG siap tampil dengan tepi kosong 4 modul sesuai standar. */
export function svgQr(teks, label = 'Kode QR') {
  const m = matriksQr(teks);
  const sisi = m.length + 8;
  const jalur = m.flatMap((baris, r) => baris.map((gelap, c) => (gelap ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('');
  return `<svg viewBox="0 0 ${sisi} ${sisi}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${sisi}v${sisi}H0z"/><path fill="#000" d="${jalur}"/></svg>`;
}
