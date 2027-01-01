if ('serviceWorker' in navigator) {
  // Kunjungan pertama belum memakai versi lama, jadi tidak ada yang perlu dimuat ulang.
  let adaVersiLama = Boolean(navigator.serviceWorker.controller);
  let sedangMengisi = false;
  let perluMuatUlang = false;

  document.addEventListener('input', () => { sedangMengisi = true; });
  window.addEventListener('hashchange', () => {
    sedangMengisi = false;
    if (perluMuatUlang) window.location.reload();
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!adaVersiLama) {
      adaVersiLama = true;
      return;
    }
    // Isian yang sedang diketik tidak boleh hilang: tunggu sampai pengguna pindah halaman.
    if (sedangMengisi) perluMuatUlang = true;
    else window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch((error) => console.error('PWA service worker registration failed:', error));
  });
}
