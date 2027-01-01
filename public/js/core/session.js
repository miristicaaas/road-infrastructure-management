import { request, resetCsrf, setAuthErrorHandler } from './http.js';

let user = null;
let appConfig = { import_max_rows: 2000 };
let authNotice = '';

setAuthErrorHandler((message) => {
  user = null;
  resetCsrf();
  authNotice = message;
  window.dispatchEvent(new CustomEvent('auth-expired', { detail: message }));
  if (location.hash !== '#login') location.hash = 'login';
});

export const currentUser = () => user;
export const setCurrentUser = (nextUser) => { user = nextUser; };
/** Mengembalikan true untuk Admin dan Super Admin. */
export const isAdmin = () => user?.role === 'Admin' || user?.role === 'Super Admin';
/** Mengembalikan true hanya untuk Super Admin. */
export const isSuperAdmin = () => user?.role === 'Super Admin';
export const mustChangePassword = () => Boolean(user?.must_change_password);
/** Batas baris impor yang disinkronkan dari konfigurasi server (IMPORT_MAX_ROWS). */
export const importMaxRows = () => Number(appConfig?.import_max_rows) || 2000;

export const consumeAuthNotice = () => {
  const notice = authNotice;
  authNotice = '';
  return notice;
};

export async function restoreSession() {
  try {
    const res = await request('GET', '/auth/me');
    user = res.user;
    if (res.config) appConfig = { ...appConfig, ...res.config };
  } catch {
    user = null;
  }
  return user;
}

export async function login(username, password, kode = '') {
  const res = await request('POST', '/auth/login', { username, password, kode });
  user = res.user;
  if (res.config) appConfig = { ...appConfig, ...res.config };
  return user;
}

export async function logout() {
  await request('POST', '/auth/logout');
  user = null;
  resetCsrf();
}
