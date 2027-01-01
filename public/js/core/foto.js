export const EKSTENSI_FOTO = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 5 * 1048576;
/** Foto kamera dikecilkan bila melewati salah satu batas ini agar unggah & PDF tetap ringan. */
const PERKECIL_DI_ATAS_BYTES = 1.5 * 1048576;
const SISI_MAKS = 2000;
const SISI_PRATINJAU = 480;

function gambarUlang(bitmap, sisiMaks) {
  const skala = Math.min(1, sisiMaks / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * skala));
  canvas.height = Math.max(1, Math.round(bitmap.height * skala));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Memeriksa satu berkas, mengecilkannya bila perlu, dan membuat pratinjau (data: agar patuh CSP). */
export async function siapkanFoto(file) {
  if (!EKSTENSI_FOTO[file.type]) throw new Error('format harus JPG, PNG, atau WebP');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('berkas gambar rusak atau tidak dapat dibaca');
  }
  try {
    let blob = file;
    if (file.size > PERKECIL_DI_ATAS_BYTES || Math.max(bitmap.width, bitmap.height) > SISI_MAKS) {
      const kecil = await new Promise((resolve) => {
        gambarUlang(bitmap, SISI_MAKS).toBlob(resolve, 'image/jpeg', 0.85);
      });
      if (kecil && kecil.size < file.size) blob = kecil;
    }
    if (blob.size > MAX_BYTES) throw new Error('ukuran melebihi 5 MB');
    return { blob, url: gambarUlang(bitmap, SISI_PRATINJAU).toDataURL('image/jpeg', 0.8) };
  } finally {
    bitmap.close();
  }
}
