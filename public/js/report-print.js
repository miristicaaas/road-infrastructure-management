(() => {
  const triggerPrint = () => {
    window.print();
  };

  document.querySelectorAll('[data-print-report]').forEach((btn) => {
    btn.addEventListener('click', triggerPrint);
  });

  document.querySelectorAll('[data-close-report]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (window.opener && !window.opener.closed) {
        window.close();
        return;
      }
      window.location.href = btn.dataset.fallback || '/#riw/laporan';
    });
  });

  if (document.body?.dataset?.autoprint === '1') {
    const imgs = [...document.querySelectorAll('img')];
    const waitAll = imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    });
    Promise.all(waitAll).then(() => {
      window.setTimeout(triggerPrint, 250);
    });
  }
})();
