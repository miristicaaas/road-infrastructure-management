import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matriksQr, svgQr } from '../../public/js/core/qr.js';

test('ukuran kode QR mengikuti panjang teks', () => {
  for (const [panjang, versi] of [[14, 1], [15, 2], [84, 5], [85, 6], [213, 10]]) {
    assert.equal(matriksQr('a'.repeat(panjang)).length, versi * 4 + 17);
  }
  assert.throws(() => matriksQr('a'.repeat(214)), /terlalu panjang/);
});

test('pola pencari ada di tiga sudut', () => {
  const m = matriksQr('otpauth://totp/uji');
  const n = m.length;
  for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    assert.deepEqual(m[r].slice(c, c + 7), new Array(7).fill(true));
    assert.equal(m[r + 1][c + 1], false);
    assert.equal(m[r + 3][c + 3], true);
  }
  assert.match(svgQr('uji'), /^<svg viewBox="0 0 29 29"/);
});
