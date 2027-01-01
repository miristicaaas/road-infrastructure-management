import { esc } from './dom.js';
import { ICON } from './icons.js';

export const kv = (label, value, { raw = false } = {}) =>
  `<div class="kv"><span>${esc(label)}</span><b>${raw ? value : esc(value)}</b></div>`;

export const kpiRow = (items) => {
  const gridClass = items.length === 1 ? 'kpi-one' : items.length === 2 ? 'g2' : items.length === 3 ? 'g3' : 'g4';
  return `
  <div class="${gridClass}" style="margin-bottom:18px">
    ${items.map(([label, value, opts = {}]) => {
      const { raw = false, icon = '', tone = 'blue' } = opts;
      const iconHtml = icon && ICON[icon]
        ? `<div class="kpi-ico tone-${esc(tone)}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${ICON[icon]}</svg></div>`
        : '';
      return `<div class="card kpi${iconHtml ? ' kpi-has-ico' : ''}">
        ${iconHtml}
        <div class="kpi-body"><small>${esc(label)}</small><b>${raw ? value : esc(value)}</b></div>
      </div>`;
    }).join('')}
  </div>`;
};

export const detailHeader = ({ backHref, backLabel, title, subtitle, editHref, canEdit }) => `
  <div class="record-head">
    <a class="record-back" href="#${esc(backHref)}">&larr; ${esc(backLabel)}</a>
    <div class="top">
      <div class="record-title"><h2>${esc(title)}</h2><span class="mut">${esc(subtitle)}</span></div>
      <div class="record-actions">${canEdit ? `<a class="btn" href="#${esc(editHref)}">Ubah Data</a><button class="d w" id="btn-delete">Hapus Data</button>` : ''}</div>
    </div>
  </div>`;

/**
 * Tombol "Cetak Detail" yang berdiri sendiri di bawah kepala rekaman
 * dipindah ke deretan aksi kepala rekaman agar tidak menggantung.
 */
export function adoptRecordPrintButton(root = document) {
  const actions = root.querySelector('.record-head .record-actions');
  if (!actions) return;
  root.querySelectorAll('.acts.no-print').forEach((acts) => {
    const buttons = acts.querySelectorAll('[data-print]');
    if (buttons.length !== 1 || acts.children.length !== 1) return;
    buttons[0].classList.add('print-moved');
    actions.prepend(buttons[0]);
    acts.remove();
  });
  if (!actions.children.length) actions.remove();
}

export const mapCard = (url) => `
  <div class="card"><h3>Lokasi di Peta</h3>
    <label for="mu">Tautan peta</label><input id="mu" value="${esc(url)}" readonly>
    <div class="acts">
      <a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>
      <button class="w" data-copy="${esc(url)}">Salin tautan</button>
    </div>
  </div>`;

/** navigator.clipboard hanya ada di HTTPS/localhost; komputer lain di jaringan kantor memakai cara lama. */
async function salinTeks(teks, tombol) {
  if (navigator.clipboard) return navigator.clipboard.writeText(teks);
  const area = document.createElement('textarea');
  area.value = teks;
  area.readOnly = true;
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  // Di dalam dialog modal, elemen di luar dialog tidak bisa mendapat fokus.
  (tombol.closest('dialog') ?? document.body).append(area);
  area.select();
  const berhasil = document.execCommand('copy');
  area.remove();
  tombol.focus();
  if (!berhasil) throw new Error('Salin ditolak peramban.');
}

export function bindCopyButtons(root = document) {
  root.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await salinTeks(button.dataset.copy, button);
        const label = button.textContent;
        button.textContent = 'Tersalin';
        setTimeout(() => { button.textContent = label; }, 1600);
      } catch {
        notify('Gagal menyalin ke clipboard.', 'error');
      }
    });
  });
}

/* ===== Komponen notifikasi & dialog (khusus halaman baru) ===== */

function toastContainer() {
  let el = document.getElementById('toast-stack');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-stack';
    el.className = 'toast-stack';
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  return el;
}

/**
 * Menampilkan notifikasi singkat (toast) tanpa memblokir interaksi pengguna.
 * @param {string} message
 * @param {'info'|'success'|'warning'|'error'} [type='info']
 */
export function notify(message, type = 'info', { duration = 4500 } = {}) {
  const stack = toastContainer();
  const item = document.createElement('div');
  item.className = `toast toast-${type}`;
  item.setAttribute('role', type === 'error' ? 'alert' : 'status');
  item.innerHTML = `<div class="toast-msg">${esc(message)}</div><button type="button" class="toast-close" aria-label="Tutup">&times;</button>`;

  const remove = () => {
    if (item.parentNode) item.remove();
  };
  item.querySelector('.toast-close').addEventListener('click', remove);
  stack.appendChild(item);

  if (duration > 0) {
    setTimeout(remove, duration);
  }
}

/** Mengubah galat API menjadi pesan teks yang rapi untuk notifikasi atau form. */
export function formatApiError(error) {
  const details = Object.values(error?.details ?? {}).filter((v) => typeof v === 'string');
  return details.length ? details.join(' ') : (error?.message || 'Terjadi kesalahan.');
}

/**
 * Dialog konfirmasi berbasis elemen <dialog> bawaan peramban (tanpa confirm()).
 * Mengembalikan Promise<boolean>.
 */
export function confirmDialog({
  title = 'Konfirmasi',
  message = '',
  detail = '',
  confirmText = 'Ya, Lanjutkan',
  cancelText = 'Batal',
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ui-dialog';
    dialog.innerHTML = `
      <div class="ui-dialog-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="ui-dialog-x" data-close aria-label="Tutup">&times;</button>
      </div>
      <div class="ui-dialog-body">
        <p>${esc(message)}</p>
        ${detail ? `<p class="mut">${esc(detail)}</p>` : ''}
      </div>
      <div class="ui-dialog-foot">
        <button type="button" class="w" data-cancel>${esc(cancelText)}</button>
        <button type="button" class="${danger ? 'd' : ''}" data-confirm>${esc(confirmText)}</button>
      </div>`;

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };

    dialog.querySelector('[data-cancel]').addEventListener('click', () => finish(false));
    dialog.querySelector('[data-close]').addEventListener('click', () => finish(false));
    dialog.querySelector('[data-confirm]').addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) finish(false);
    });

    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

/**
 * Dialog informasi (misalnya kata sandi sementara atau detail JSON audit log).
 * Mengembalikan Promise<void>.
 */
export function infoDialog({
  title = 'Informasi',
  contentHtml = '',
  closeText = 'Tutup',
  wide = false,
} = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = wide ? 'ui-dialog ui-dialog-wide' : 'ui-dialog';
    dialog.innerHTML = `
      <div class="ui-dialog-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="ui-dialog-x" data-close aria-label="Tutup">&times;</button>
      </div>
      <div class="ui-dialog-body">${contentHtml}</div>
      <div class="ui-dialog-foot">
        <button type="button" data-close>${esc(closeText)}</button>
      </div>`;

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve();
    };

    dialog.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', finish));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish();
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) finish();
    });

    document.body.appendChild(dialog);
    bindCopyButtons(dialog);
    dialog.showModal();
  });
}

/** Format "2026-11-23 14:30:00" -> "23/11/2026 14:30" */
export function formatDateTimeId(mysqlDateTime) {
  if (!mysqlDateTime) return '—';
  const [datePart, timePart = ''] = String(mysqlDateTime).split(/[ T]/);
  const dateFormatted = datePart ? datePart.split('-').reverse().join('/') : '';
  const hm = timePart ? timePart.slice(0, 5) : '';
  return hm ? `${dateFormatted} ${hm}` : dateFormatted;
}

/** Tombol cetak laporan (memakai CSS @media print bawaan peramban). */
export const printButtonHtml = (label = 'Cetak') =>
  `<button type="button" class="w no-print" data-print>${esc(label)}</button>`;

export function bindPrintButtons(root = document) {
  root.querySelectorAll('[data-print]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      // Foto pada tab yang belum dibuka belum dimuat; tunggu agar tidak tercetak kosong.
      const foto = [...document.querySelectorAll('main img[loading="lazy"]')];
      foto.forEach((img) => { img.loading = 'eager'; });
      await Promise.race([
        Promise.allSettled(foto.map((img) => img.decode())),
        new Promise((resolve) => { setTimeout(resolve, 10000); }),
      ]);
      window.print();
    });
  });
}

/**
 * Render tab detail aset secara seragam dan aman CSP.
 * @param {Array<{id: string, label: string, html: string}>} tabs
 */
export function renderDetailTabs(tabs, activeId = null) {
  // Tab terakhir dicatat di alamat (?tab=...) agar tetap terbuka setelah data disimpan atau dihapus.
  const fromHash = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab');
  const firstId = activeId || tabs.find((t) => t.id === fromHash)?.id || tabs[0]?.id || '';
  const buttons = tabs
    .map((t) => `<button type="button" class="tab-btn ${t.id === firstId ? 'active' : ''}" data-tab-btn="${esc(t.id)}">${esc(t.label)}</button>`)
    .join('');
  const panels = tabs
    .map((t) => `<div class="tab-panel" data-tab-panel="${esc(t.id)}" ${t.id === firstId ? '' : 'hidden'}>${t.html}</div>`)
    .join('');
  return `<div class="tabs no-print">${buttons}</div>${panels}`;
}

export function bindDetailTabs(root = document) {
  const btns = [...root.querySelectorAll('[data-tab-btn]')];
  const panels = [...root.querySelectorAll('[data-tab-panel]')];
  if (!btns.length) return;
  btns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-tab-btn');
      btns.forEach((b) => b.classList.toggle('active', b === btn));
      panels.forEach((p) => { p.hidden = p.getAttribute('data-tab-panel') !== target; });
      history.replaceState(history.state, '', `${location.hash.split('?')[0]}?tab=${encodeURIComponent(target)}`);
    });
  });
}

/** Tabel riwayat perubahan dari audit_log (khusus Super Admin). */
export function renderAuditChangeCard(rows = [], canView = false) {
  if (!canView) {
    return '<div class="card"><p class="mut">Catatan perubahan detail (audit log) hanya tersedia untuk Super Admin.</p></div>';
  }
  return `
    <div class="card">
      <h3>Perubahan Data (${rows.length})</h3>
      <table>
        <tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Kunci</th></tr>
        ${rows.map((r) => `
          <tr>
            <td>${esc(formatDateTimeId(r.dibuat_pada))}</td>
            <td><b>${esc(r.username)}</b>${r.role ? ` <span class="mut">(${esc(r.role)})</span>` : ''}</td>
            <td>${esc(r.aksi)}</td>
            <td>${esc(r.kunci)}</td>
          </tr>`).join('') || '<tr><td colspan="4" class="mut">Belum ada catatan perubahan.</td></tr>'}
      </table>
    </div>`;
}
