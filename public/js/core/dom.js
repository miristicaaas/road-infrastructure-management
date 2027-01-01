const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
export const $ = (selector, root = document) => root.querySelector(selector);
export const render = (html) => { $('#app').innerHTML = html; };

/** Bila logo gagal dimuat, ganti dengan inisial "BM". */
export function bindLogoFallback() {
  document.querySelectorAll('img[data-logo]').forEach((img) => {
    img.addEventListener('error', () => {
      const badge = document.createElement('span');
      badge.className = 'lgf';
      badge.textContent = 'BM';
      img.replaceWith(badge);
    }, { once: true });
  });
}

/** Elemen dengan atribut data-go berpindah halaman saat diklik atau ditekan Enter. */
export function bindNavigation() {
  const go = (event) => {
    if (event.type === 'click' && event.target?.closest?.('a, button, input, select, textarea, label')) {
      return;
    }
    const target = event.target?.closest?.('[data-go]');
    if (target) {
      const dest = target.getAttribute('data-go');
      if (dest) location.hash = dest;
    }
  };
  document.addEventListener('click', go);
  document.addEventListener('keydown', (event) => { if (event.key === 'Enter') go(event); });
}
