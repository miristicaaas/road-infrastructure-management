import { $, esc } from './dom.js';
import { ambilLokasi } from './maps.js';

export const field = (id, label, value, attrs = '') =>
  `<div><label for="${id}">${label}</label><input id="${id}" value="${esc(value)}" ${attrs}></div>`;

export const select = (id, label, options, selected, attrs = '') => `
  <div><label for="${id}">${label}</label><select id="${id}" ${attrs}>
    ${options.map(([value, text]) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(text)}</option>`).join('')}
  </select></div>`;

export const read = (id) => $('#' + id).value.trim();

/** Angka dari input (koma atau titik); null bila kosong. */
export const readNumber = (id) => {
  const text = read(id).replace(',', '.');
  return text === '' ? null : Number(text);
};

export const readNumbers = (prefix, count) =>
  Array.from({ length: count }, (_, i) => {
    const id = prefix + i;
    const value = readNumber(id);
    if (value === null) return 0;
    if (!Number.isFinite(value)) {
      const label = document.querySelector(`label[for="${id}"]`)?.textContent.trim() || id;
      throw new Error(`Nilai ${label} harus berupa angka.`);
    }
    return value;
  });

export const showErrors = (error) => {
  const messages = Object.values(error.details ?? {});
  alert(messages.length ? messages.join('\n') : error.message);
};

export function bindGeolocation(button) {
  button.addEventListener('click', () => ambilLokasi((coords) => {
    $('#lat').value = coords.latitude.toFixed(6);
    $('#lng').value = coords.longitude.toFixed(6);
  }));
}
