import { ADMIN_MENU, MENU } from './constants.js';
import { $, bindLogoFallback, esc, render } from './dom.js';
import { request } from './http.js';
import { ICON } from './icons.js';
import { refresh } from './router.js';
import { currentUser, isSuperAdmin, logout, mustChangePassword } from './session.js';
import { getInstansi, kopHtml, logoSrc, namaDinas } from './settings.js';
import { adoptRecordPrintButton } from './ui.js';
import { getActiveYear, getYearList, setActiveYear, yearOptionLabel } from './year.js';

/** Pengelompokan menu utama di sidebar (kunci mengikuti MENU di constants.js). */
const NAV_GROUPS = [
  ['Ikhtisar', ['dashboard', 'peta']],
  ['Inventaris', ['ruas', 'jbt', 'trotoar']],
  ['Kegiatan & Arsip', ['riw', 'dok']],
  ['Pengelolaan Data', ['io', 'tahun']],
];

const LABELS = Object.fromEntries([...MENU, ...ADMIN_MENU, ['akun', 'Akun Saya']]);

const svgIcon = (key, cls = 'ni') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[key] ?? ''}</svg>`;

const LOGOUT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>';
const SEARCH_ICON = '<svg class="gs-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

const menuItem = (key, active) => `
  <a href="#${key}" class="${key === active ? 'on' : ''}" ${key === active ? 'aria-current="page"' : ''}>
    ${svgIcon(key)}
    <span>${esc(LABELS[key] ?? key)}</span>
  </a>`;

/** Grup menu tempat halaman aktif berada (untuk breadcrumb & label kecil di atas judul). */
function groupOf(active) {
  if (ADMIN_MENU.some(([key]) => key === active)) return 'Administrasi';
  if (active === 'akun') return 'Akun';
  return NAV_GROUPS.find(([, keys]) => keys.includes(active))?.[0] ?? '';
}

function buildNav(active, locked) {
  if (locked) return '';
  const known = new Set(MENU.map(([key]) => key));
  const grouped = new Set(NAV_GROUPS.flatMap(([, keys]) => keys));
  const groups = NAV_GROUPS.map(([label, keys]) => [label, keys.filter((key) => known.has(key))]);
  const rest = MENU.map(([key]) => key).filter((key) => !grouped.has(key));
  if (rest.length) groups[groups.length - 1][1].push(...rest);

  const main = groups
    .filter(([, keys]) => keys.length)
    .map(([label, keys]) => `<div class="nav-group">${esc(label)}</div>${keys.map((key) => menuItem(key, active)).join('')}`)
    .join('');
  const admin = isSuperAdmin()
    ? `<div class="nav-group">Administrasi</div>${ADMIN_MENU.map(([key]) => menuItem(key, active)).join('')}`
    : '';
  // Di ponsel sidebar menjadi menu bawah; "Akun Saya" tetap tersedia di sana.
  const account = `<a href="#akun" class="nav-mobile-only ${active === 'akun' ? 'on' : ''}">${svgIcon('akun')}<span>Akun Saya</span></a>`;
  return main + admin + account;
}

function todayLabel() {
  try {
    return new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return '';
  }
}

/** Mengganti tahun aktif dari sidebar lalu membuka ulang halaman pada tahun tersebut. */
function switchYear(nextYear) {
  const prev = getActiveYear();
  setActiveYear(nextYear);
  const raw = location.hash.slice(1);
  const [path, query = ''] = raw.split('?');
  const segments = path.split('/');
  const idx = segments.findIndex((seg, i) => i > 0 && seg === String(prev));
  if (idx > 0) {
    segments[idx] = String(nextYear);
    location.hash = segments.join('/') + (query ? `?${query}` : '');
    return;
  }
  if (segments[0] === 'dashboard') {
    const qs = new URLSearchParams(query);
    qs.set('tahun', String(nextYear));
    qs.delete('pembanding');
    location.hash = `dashboard?${qs}`;
    return;
  }
  refresh();
}

// Pintasan "/" untuk langsung ke kolom pencarian (dipasang sekali saja).
let searchShortcutBound = false;
function bindSearchShortcut() {
  if (searchShortcutBound) return;
  searchShortcutBound = true;
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const el = document.activeElement;
    if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return;
    const input = document.getElementById('global-search');
    if (!input) return;
    event.preventDefault();
    input.focus();
  });
}

function bindGlobalSearch(locked) {
  const input = $('#global-search');
  const box = $('#global-search-results');
  if (!input || !box || locked) return;

  let timer = null;
  let seq = 0;

  const hide = () => { box.hidden = true; };

  input.addEventListener('input', () => {
    const q = input.value.trim();
    clearTimeout(timer);
    if (q.length < 2) {
      hide();
      return;
    }
    timer = setTimeout(async () => {
      const ticket = ++seq;
      try {
        const res = await request('GET', `/cari?q=${encodeURIComponent(q)}&tahun=${getActiveYear()}`);
        if (ticket !== seq) return;
        const { ruas = [], jembatan = [], trotoar = [] } = res.data ?? {};
        const items = [
          ...ruas.map((r) => `<a class="gs-item" href="#ruas/${r.tahun}/${r.id}"><b>Ruas</b> · ${esc(r.nama)} <small>${esc(r.kecamatan)}</small></a>`),
          ...jembatan.map((j) => `<a class="gs-item" href="#jbt/${j.tahun}/${esc(j.no)}"><b>Jembatan</b> · ${esc(j.nama)} <small>${esc(j.no)} · ${esc(j.kecamatan)}</small></a>`),
          ...trotoar.map((t) => `<a class="gs-item" href="#trotoar/${t.tahun}/${t.no}"><b>Trotoar ${t.tahun}</b> · ${esc(t.jalan)} <small>${esc(t.kegiatan)}</small></a>`),
        ];
        box.innerHTML = items.length
          ? items.join('')
          : '<div class="gs-empty mut">Tidak ada hasil yang cocok.</div>';
        box.hidden = false;
      } catch {
        hide();
      }
    }, 240);
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('.global-search-wrap')) hide();
  });
}

/**
 * Merapikan isi halaman secara seragam:
 * - tombol aksi (Cetak, + Tambah) di bilah filter daftar dipindah ke kepala halaman;
 * - filter tambahan dibungkus panel "Filter lanjutan" yang bisa dibuka-tutup.
 */
function enhanceContent(section, actionsSlot) {
  const filterBar = section.querySelector('.bar.list-filter');
  const actCell = filterBar?.querySelector(':scope > .act-cell');
  if (actCell && actionsSlot) {
    actionsSlot.append(...actCell.childNodes);
    actCell.remove();
    filterBar.classList.add('no-actions');
  }

  const extra = section.querySelector('.card.filter-extra');
  if (extra && !extra.closest('details')) {
    const fields = [...extra.querySelectorAll('select, input')];
    const activeCount = fields.filter((el) => {
      if (el.type === 'checkbox') return el.checked;
      if (/sort/i.test(el.id)) return false;
      return String(el.value ?? '').trim() !== '';
    }).length;
    const details = document.createElement('details');
    details.className = 'filter-more no-print';
    if (activeCount > 0) details.open = true;
    const summary = document.createElement('summary');
    summary.innerHTML = `<span>Filter lanjutan &amp; urutan</span>${activeCount ? `<em>${activeCount} aktif</em>` : ''}`;
    extra.removeAttribute('style');
    extra.parentNode.insertBefore(details, extra);
    details.append(summary, extra);
  }

  adoptRecordPrintButton(section);
  enhanceForm(section);
}

/**
 * Halaman formulir (tombol #btn-save langsung di dalam section):
 * judul tiap bagian di kolom kiri bernomor, isian di kanan,
 * dan tombol Simpan/Batal dipindah ke bilah aksi yang menempel di bawah.
 */
function enhanceForm(section) {
  const save = section.querySelector(':scope > #btn-save');
  if (!save) return;
  section.classList.add('is-form');

  let no = 0;
  section.querySelectorAll(':scope > .card').forEach((card) => {
    const h3 = card.querySelector(':scope > h3:first-child');
    if (!h3) return;
    no += 1;
    card.classList.add('form-sec');
    const head = document.createElement('div');
    head.className = 'form-sec-head';
    const num = document.createElement('span');
    num.className = 'form-sec-no';
    num.textContent = String(no).padStart(2, '0');
    head.append(num, h3);
    const content = document.createElement('div');
    content.className = 'form-sec-body';
    content.append(...card.childNodes);
    card.append(head, content);
  });

  const bar = document.createElement('div');
  bar.className = 'form-actions no-print';
  bar.innerHTML = '<span class="form-actions-note">Periksa kembali isian sebelum menyimpan.</span><div class="form-actions-btns"></div>';
  const btns = bar.querySelector('.form-actions-btns');
  const others = [];
  let node = save.nextSibling;
  while (node) {
    const next = node.nextSibling;
    if (node.nodeType === 1 && node.matches('a.btn, button')) others.push(node);
    else if (node.nodeType === 3 && !node.textContent.trim()) node.remove();
    node = next;
  }
  btns.append(...others, save);
  section.append(bar);
}

/**
 * Kerangka halaman aplikasi.
 * @param {string} active  kunci menu aktif
 * @param {string} title   judul halaman
 * @param {string} subtitle keterangan singkat di bawah judul
 * @param {string} body    isi halaman (HTML)
 */
export function page(active, title, subtitle, body) {
  const user = currentUser();
  const locked = mustChangePassword();
  const inst = getInstansi();
  const logo = logoSrc();
  const contactLine = [inst.alamat, inst.kontak].filter(Boolean).join(' · ');
  const activeYear = getActiveYear();
  const years = getYearList();
  const group = groupOf(active);
  const menuLabel = LABELS[active] ?? '';

  const displayName = user.full_name || user.username || 'Pengguna';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  const crumbs = [
    `<a href="#dashboard">${esc(inst.unit_kerja)}</a>`,
    group && group !== 'Ikhtisar' ? `<span>${esc(group)}</span>` : '',
    menuLabel && menuLabel !== title ? `<a href="#${esc(active)}">${esc(menuLabel)}</a>` : '',
    `<span aria-current="page">${esc(title)}</span>`,
  ].filter(Boolean).join('<i aria-hidden="true">/</i>');

  render(`
    <aside class="no-print">
      <div class="brand">
        <img src="${esc(logo)}" alt="Logo Instansi" data-logo>
        <div><b>${esc(namaDinas())}</b><small>${esc(inst.unit_kerja)}</small></div>
      </div>
      ${locked ? '' : `
        <label class="side-year" for="side-year">
          <span>Tahun data aktif</span>
          <select id="side-year" aria-label="Ganti tahun data aktif">
            ${years.map((y) => `<option value="${y}" ${Number(y) === Number(activeYear) ? 'selected' : ''}>${esc(yearOptionLabel(y))}</option>`).join('')}
          </select>
        </label>`}
      <nav class="side-nav" aria-label="Navigasi utama">
        ${buildNav(active, locked)}
      </nav>
      <div class="side-user">
        <a class="side-user-main ${active === 'akun' ? 'on' : ''}" href="#akun" title="Pengaturan akun">
          <span class="hdr-avatar" aria-hidden="true">${esc(initials)}</span>
          <span class="side-user-meta"><b>${esc(displayName)}</b><small>${esc(user.role)}</small></span>
        </a>
        <a href="#" class="side-logout js-logout" title="Keluar dari sistem" aria-label="Keluar dari sistem">${LOGOUT_ICON}</a>
      </div>
    </aside>
    <main>
      <header class="topbar no-print">
        <div class="hh">
          <img class="hl" src="${esc(logo)}" alt="" data-logo>
          <nav class="crumbs" aria-label="Lokasi halaman">${crumbs}</nav>
        </div>
        <div class="header-right">
          ${locked ? '' : `
            <div class="global-search-wrap">
              ${SEARCH_ICON}
              <input id="global-search" type="search" aria-label="Pencarian global" placeholder="Cari ruas, jembatan, trotoar…" autocomplete="off">
              <kbd class="gs-kbd" aria-hidden="true">/</kbd>
              <div id="global-search-results" class="gs-dropdown" hidden></div>
            </div>`}
          <span class="topbar-date">${esc(todayLabel())}</span>
          <div class="hdr-toolbar">
            <span class="hdr-year-pill">${esc(activeYear)}</span>
            <a class="hdr-user" href="#akun" title="Pengaturan akun"><span class="hdr-avatar" aria-hidden="true">${esc(initials)}</span></a>
            <a href="#" id="logout" class="hdr-logout js-logout" title="Keluar dari sistem" aria-label="Keluar dari sistem">${LOGOUT_ICON}</a>
          </div>
        </div>
      </header>
      <div class="page-head no-print">
        <div class="page-head-text">
          ${group ? `<span class="page-eyebrow">${esc(group)}</span>` : ''}
          <h1>${esc(title)}</h1>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <div class="page-actions" id="page-actions"></div>
      </div>
      <div class="print-only-header">
        ${kopHtml()}
        <div class="kop-judul"><b>${esc(title)}</b>${subtitle ? `<span>${esc(subtitle)}</span>` : ''}</div>
      </div>
      <section>${body}</section>
      <footer class="app-foot no-print">
        <span><b>${esc(inst.nama_instansi)}</b> — ${esc(inst.unit_kerja)}</span>
        <span>${esc(inst.tagline)}${contactLine ? ` · ${esc(contactLine)}` : ''}</span>
      </footer>
      ${inst.footer_laporan ? `<div class="print-only-footer">${esc(inst.footer_laporan)}</div>` : ''}
    </main>`);

  const section = document.querySelector('main > section');
  const actions = $('#page-actions');
  if (section) enhanceContent(section, actions);
  if (actions && !actions.children.length) actions.remove();

  bindLogoFallback();
  bindGlobalSearch(locked);
  bindSearchShortcut();
  $('#side-year')?.addEventListener('change', (event) => switchYear(Number(event.target.value)));
  document.querySelectorAll('.js-logout').forEach((el) => {
    el.addEventListener('click', async (event) => {
      event.preventDefault();
      await logout();
      location.hash = 'login';
    });
  });
}
