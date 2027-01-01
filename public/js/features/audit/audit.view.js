import { $, esc } from '../../core/dom.js';
import { pill } from '../../core/format.js';
import { page } from '../../core/layout.js';
import { isSuperAdmin } from '../../core/session.js';
import { formatApiError, formatDateTimeId, infoDialog, notify } from '../../core/ui.js';
import { downloadTableXlsx } from '../../core/xlsx/table.js';
import { listAudit, listLoginGagal, recordAuditExport } from './audit.api.js';

const state = {
  tab: 'log',
  pengguna: '',
  aksi: '',
  entitas: '',
  hasil: '',
  dari: '',
  sampai: '',
  page: 1,
  per_page: 25,
};

const hasilPill = (hasil) => {
  if (hasil === 'berhasil') return pill('Berhasil', 'b');
  if (hasil === 'ditolak') return pill('Ditolak', 'r');
  if (hasil === 'gagal') return pill('Gagal', 'x');
  return pill(hasil || '—', 's');
};

const formatJson = (value) => (value === null || value === undefined
  ? '—'
  : JSON.stringify(value, null, 2));

export function openAuditDetail(entry) {
  infoDialog({
    title: `Detail Aktivitas #${entry.id}`,
    wide: true,
    contentHtml: `
      <div class="audit-meta">
        <div><span>Waktu</span><b>${esc(formatDateTimeId(entry.dibuat_pada))}</b></div>
        <div><span>Pengguna</span><b>${esc(entry.username)}${entry.role ? ` (${esc(entry.role)})` : ''}</b></div>
        <div><span>Aksi / Entitas</span><b>${esc(entry.aksi)} · ${esc(entry.entitas)}</b></div>
        <div><span>Kunci / Hasil</span><b>${esc(entry.kunci)} · ${esc(entry.hasil)}</b></div>
        <div><span>Alamat IP</span><b>${esc(entry.ip || '—')}</b></div>
      </div>
      <div class="g2 diff-grid">
        <div>
          <h4>Sebelum</h4>
          <pre class="json-box">${esc(formatJson(entry.sebelum))}</pre>
        </div>
        <div>
          <h4>Sesudah</h4>
          <pre class="json-box">${esc(formatJson(entry.sesudah))}</pre>
        </div>
      </div>`,
    closeText: 'Tutup',
  });
}

function renderForbidden() {
  notify('Anda tidak memiliki akses ke halaman Log Aktivitas.', 'error');
  page('dashboard', 'Akses Ditolak', '403 · Khusus Super Admin', `
    <div class="card">
      <h3>Akses Ditolak</h3>
      <p>Halaman log aktivitas seluruh pengguna hanya dapat diakses oleh <b>Super Admin</b>.</p>
      <p class="mut">Untuk melihat riwayat aktivitas milik Anda sendiri, buka halaman <a href="#akun">Akun Saya</a>.</p>
      <div class="acts"><a class="btn" href="#dashboard">Kembali ke Dashboard</a></div>
    </div>`);
}

export async function auditView() {
  if (!isSuperAdmin()) {
    renderForbidden();
    return;
  }

  let currentItems = [];
  let filterOptions = { aksi: [], entitas: [], hasil: ['berhasil', 'gagal', 'ditolak'] };

  page('audit', 'Log Aktivitas', 'Catatan seluruh aktivitas sistem dan percobaan login gagal', `
    <div class="tabs" role="tablist">
      <button type="button" class="tab-btn ${state.tab === 'log' ? 'active' : ''}" data-tab="log" role="tab" aria-selected="${state.tab === 'log'}">Log Aktivitas</button>
      <button type="button" class="tab-btn ${state.tab === 'gagal' ? 'active' : ''}" data-tab="gagal" role="tab" aria-selected="${state.tab === 'gagal'}">Percobaan Login Gagal (24 Jam)</button>
    </div>

    <div id="tab-log" ${state.tab !== 'log' ? 'hidden' : ''}>
      <form id="audit-filter" class="card audit-filter-card">
        <div class="audit-filter-grid">
          <div>
            <label for="af-user">Pengguna</label>
            <input id="af-user" placeholder="Cari username" value="${esc(state.pengguna)}">
          </div>
          <div>
            <label for="af-aksi">Aksi</label>
            <select id="af-aksi"><option value="">Semua aksi</option></select>
          </div>
          <div>
            <label for="af-entitas">Entitas</label>
            <select id="af-entitas"><option value="">Semua entitas</option></select>
          </div>
          <div>
            <label for="af-hasil">Hasil</label>
            <select id="af-hasil">
              <option value="">Semua hasil</option>
              <option value="berhasil" ${state.hasil === 'berhasil' ? 'selected' : ''}>Berhasil</option>
              <option value="gagal" ${state.hasil === 'gagal' ? 'selected' : ''}>Gagal</option>
              <option value="ditolak" ${state.hasil === 'ditolak' ? 'selected' : ''}>Ditolak</option>
            </select>
          </div>
          <div>
            <label for="af-dari">Dari Tanggal</label>
            <input id="af-dari" type="date" value="${esc(state.dari)}">
          </div>
          <div>
            <label for="af-sampai">Sampai Tanggal</label>
            <input id="af-sampai" type="date" value="${esc(state.sampai)}">
          </div>
        </div>
        <div class="acts" style="margin-bottom:0">
          <button type="submit">Terapkan Filter</button>
          <button type="button" class="w" id="af-reset">Reset Filter</button>
          <button type="button" class="w" id="af-export">Ekspor Excel</button>
        </div>
      </form>
      <div class="card" id="audit-table"><p class="mut">Memuat catatan aktivitas...</p></div>
    </div>

    <div id="tab-gagal" ${state.tab !== 'gagal' ? 'hidden' : ''}>
      <div class="card">
        <div class="top" style="margin:0 0 12px">
          <div style="display:block">
            <h3 style="border:0;margin:0;padding:0">Percobaan Login Gagal (24 Jam Terakhir)</h3>
            <small class="mut">Data dari tabel pembatasan percobaan login dalam 24 jam terakhir.</small>
          </div>
          <button type="button" class="w sm" id="btn-reload-gagal">Muat Ulang</button>
        </div>
        <div id="gagal-table"><p class="mut">Memuat data...</p></div>
      </div>
    </div>`);

  const fillSelect = (id, options, selected, emptyLabel) => {
    const el = $('#' + id);
    if (!el) return;
    const merged = selected && !options.includes(selected) ? [selected, ...options] : options;
    el.innerHTML = `<option value="">${esc(emptyLabel)}</option>`
      + merged.map((v) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(v)}</option>`).join('');
  };

  const renderAttempts = (rows) => {
    const box = $('#gagal-table');
    if (!box) return;
    if (!rows.length) {
      box.innerHTML = '<p class="mut">Tidak ada percobaan login gagal yang tercatat dalam 24 jam terakhir.</p>';
      return;
    }
    box.innerHTML = `
      <table>
        <tr><th class="n">No.</th><th>Waktu</th><th>Username Dicoba</th><th>Alamat IP</th></tr>
        ${rows.map((r, i) => `
          <tr>
            <td class="n">${i + 1}</td>
            <td>${esc(formatDateTimeId(r.attempted_at))}</td>
            <td><b>${esc(r.username)}</b></td>
            <td>${esc(r.ip || '—')}</td>
          </tr>`).join('')}
      </table>
      <p class="mut">Total ${rows.length} percobaan gagal dalam 24 jam terakhir.</p>`;
  };

  const loadLogs = async () => {
    const box = $('#audit-table');
    if (!box) return;
    try {
      const res = await listAudit(state);
      currentItems = res.data ?? [];
      const p = res.pagination ?? { page: 1, per_page: state.per_page, total: currentItems.length, total_pages: 1 };
      state.page = p.page;

      if (res.filters) {
        filterOptions = res.filters;
        fillSelect('af-aksi', filterOptions.aksi ?? [], state.aksi, 'Semua aksi');
        fillSelect('af-entitas', filterOptions.entitas ?? [], state.entitas, 'Semua entitas');
      }
      if (Array.isArray(res.login_attempts)) {
        renderAttempts(res.login_attempts);
      }

      if (!currentItems.length) {
        box.innerHTML = '<p class="mut">Tidak ada catatan aktivitas yang sesuai dengan filter.</p>';
        return;
      }

      box.innerHTML = `
        <table>
          <tr>
            <th>Waktu</th>
            <th>Pengguna</th>
            <th>Role</th>
            <th>Aksi</th>
            <th>Entitas</th>
            <th>Kunci</th>
            <th>Hasil</th>
            <th>IP</th>
            <th>Detail</th>
          </tr>
          ${currentItems.map((item) => {
            const hasDiff = item.sebelum !== null || item.sesudah !== null;
            return `<tr>
              <td>${esc(formatDateTimeId(item.dibuat_pada))}</td>
              <td><b>${esc(item.username)}</b></td>
              <td>${esc(item.role || '—')}</td>
              <td>${esc(item.aksi)}</td>
              <td>${esc(item.entitas)}</td>
              <td>${esc(item.kunci)}</td>
              <td>${hasilPill(item.hasil)}</td>
              <td>${esc(item.ip || '—')}</td>
              <td>${hasDiff
                ? `<button type="button" class="w sm" data-detail="${item.id}">Lihat</button>`
                : '<span class="mut">—</span>'}</td>
            </tr>`;
          }).join('')}
        </table>
        <div class="pager">
          <span class="mut">Halaman ${p.page} dari ${p.total_pages} · Total ${p.total} catatan</span>
          <div class="pager-controls">
            <select id="af-per-page" aria-label="Jumlah per halaman">
              ${[25, 50, 100].map((n) => `<option value="${n}" ${p.per_page === n ? 'selected' : ''}>${n} / halaman</option>`).join('')}
            </select>
            <button type="button" class="w sm" id="pg-prev" ${p.page <= 1 ? 'disabled' : ''}>&larr; Sebelumnya</button>
            <button type="button" class="w sm" id="pg-next" ${p.page >= p.total_pages ? 'disabled' : ''}>Berikutnya &rarr;</button>
          </div>
        </div>`;

      $('#af-per-page')?.addEventListener('change', (e) => {
        state.per_page = Number(e.target.value);
        state.page = 1;
        loadLogs();
      });
      $('#pg-prev')?.addEventListener('click', () => {
        if (state.page > 1) {
          state.page -= 1;
          loadLogs();
        }
      });
      $('#pg-next')?.addEventListener('click', () => {
        if (state.page < p.total_pages) {
          state.page += 1;
          loadLogs();
        }
      });
    } catch (error) {
      const msg = formatApiError(error);
      box.innerHTML = `<p class="err">${esc(msg)}</p>`;
      notify(msg, 'error');
    }
  };

  const loadAttempts = async () => {
    try {
      const rows = await listLoginGagal();
      renderAttempts(rows);
    } catch (error) {
      notify(formatApiError(error), 'error');
    }
  };

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        const active = b.dataset.tab === state.tab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      $('#tab-log').hidden = state.tab !== 'log';
      $('#tab-gagal').hidden = state.tab !== 'gagal';
      if (state.tab === 'gagal') loadAttempts();
    });
  });

  $('#audit-filter').addEventListener('submit', (event) => {
    event.preventDefault();
    state.pengguna = $('#af-user').value.trim();
    state.aksi = $('#af-aksi').value;
    state.entitas = $('#af-entitas').value;
    state.hasil = $('#af-hasil').value;
    state.dari = $('#af-dari').value;
    state.sampai = $('#af-sampai').value;
    state.page = 1;
    loadLogs();
  });

  $('#af-reset').addEventListener('click', () => {
    state.pengguna = '';
    state.aksi = '';
    state.entitas = '';
    state.hasil = '';
    state.dari = '';
    state.sampai = '';
    state.page = 1;
    $('#af-user').value = '';
    $('#af-aksi').value = '';
    $('#af-entitas').value = '';
    $('#af-hasil').value = '';
    $('#af-dari').value = '';
    $('#af-sampai').value = '';
    loadLogs();
  });

  $('#af-export').addEventListener('click', async () => {
    const btn = $('#af-export');
    btn.disabled = true;
    try {
      const res = await listAudit({ ...state, page: 1, per_page: 500 });
      const rows = (res.data ?? []).map((item) => ({
        waktu: item.dibuat_pada,
        username: item.username,
        role: item.role || '',
        aksi: item.aksi,
        entitas: item.entitas,
        kunci: item.kunci,
        hasil: item.hasil,
        ip: item.ip || '',
        sebelum: item.sebelum ? JSON.stringify(item.sebelum) : '',
        sesudah: item.sesudah ? JSON.stringify(item.sesudah) : '',
      }));
      if (!rows.length) {
        notify('Tidak ada catatan aktivitas untuk diekspor.', 'warning');
        return;
      }
      const headers = [
        ['waktu', 'Waktu'],
        ['username', 'Pengguna'],
        ['role', 'Role'],
        ['aksi', 'Aksi'],
        ['entitas', 'Entitas'],
        ['kunci', 'Kunci'],
        ['hasil', 'Hasil'],
        ['ip', 'Alamat IP'],
        ['sebelum', 'Sebelum'],
        ['sesudah', 'Sesudah'],
      ];
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTableXlsx(`log-aktivitas-${stamp}`, 'Log Aktivitas', headers, rows);
      await recordAuditExport(rows.length).catch(() => {});
      notify(`Berhasil mengekspor ${rows.length} catatan aktivitas ke Excel.`, 'success');
    } catch (error) {
      notify(formatApiError(error), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#audit-table').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-detail]');
    if (!btn) return;
    const entry = currentItems.find((i) => i.id === Number(btn.dataset.detail));
    if (entry) openAuditDetail(entry);
  });

  $('#btn-reload-gagal').addEventListener('click', loadAttempts);

  await loadLogs();
}
