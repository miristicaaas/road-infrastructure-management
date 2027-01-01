let csrfToken = null;

export class ApiError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const resetCsrf = () => { csrfToken = null; };

let authErrorHandler = null;
export const setAuthErrorHandler = (handler) => { authErrorHandler = handler; };

async function sendRequest(method, path, body, retriedCsrf = false) {
  const headers = { Accept: 'application/json' };
  const isForm = body instanceof FormData;
  if (method !== 'GET') {
    if (!csrfToken) {
      const csrfRes = await sendRequest('GET', '/auth/csrf');
      csrfToken = csrfRes?.token || null;
      if (!csrfToken) throw new ApiError(500, 'Gagal mengambil token CSRF dari server.');
    }
    if (!isForm) headers['Content-Type'] = 'application/json';
    headers['X-CSRF-TOKEN'] = csrfToken;
  }
  const res = await fetch('/api' + path, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined || isForm ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 419 && !retriedCsrf) {
    resetCsrf();
    csrfToken = (await sendRequest('GET', '/auth/csrf', undefined, true)).token;
    return sendRequest(method, path, body, true);
  }
  if (res.status === 401 && path !== '/auth/login' && path !== '/auth/me') {
    const message = 'Sesi berakhir, silakan login kembali.';
    authErrorHandler?.(message);
    throw new ApiError(res.status, message, data.details);
  }
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Terjadi kesalahan.', data.details);
  return data;
}

export async function request(method, path, body) {
  return sendRequest(method, path, body);
}
