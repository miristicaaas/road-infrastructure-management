import { $, bindLogoFallback, render } from '../../core/dom.js';
import { consumeAuthNotice, login } from '../../core/session.js';
import { loadInstansi } from '../../core/settings.js';
import { buildLoginMarkup } from './login.markup.js';

window.addEventListener('auth-expired', (event) => {
  const error = $('#le');
  if (error) error.textContent = event.detail;
});

export async function loginView() {
  await loadInstansi();
  render(buildLoginMarkup());
  bindLogoFallback();
  $('#le').textContent = consumeAuthNotice();

  $('#pw-toggle').addEventListener('click', (event) => {
    const input = $('#lp');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    event.target.textContent = show ? 'Sembunyikan' : 'Tampilkan';
  });

  $('#login').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const user = await login($('#lu').value.trim(), $('#lp').value, $('#lk').value.trim());
      location.hash = user?.must_change_password ? 'akun' : 'dashboard';
    } catch (error) {
      $('#le').textContent = error.message;
      if (error.details?.perlu_kode) {
        $('#lk-box').hidden = false;
        $('#lk').value = '';
        $('#lk').focus();
      }
    }
  });
}
