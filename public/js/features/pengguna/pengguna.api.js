import { request } from '../../core/http.js';

export const listPengguna = (filter = {}) => {
  const params = new URLSearchParams();
  if (filter.q) params.set('q', filter.q);
  if (filter.status) params.set('status', filter.status);
  if (filter.role) params.set('role', filter.role);
  const query = params.toString();
  return request('GET', `/pengguna${query ? `?${query}` : ''}`).then((r) => r.data);
};

export const getPengguna = (id) => request('GET', `/pengguna/${id}`).then((r) => r.data);
export const createPengguna = (data) => request('POST', '/pengguna', data).then((r) => r.data);
export const updatePengguna = (id, data) => request('PUT', `/pengguna/${id}`, data).then((r) => r.data);
export const deletePengguna = (id) => request('DELETE', `/pengguna/${id}`);
export const updateStatusPengguna = (id, isActive) =>
  request('POST', `/pengguna/${id}/status`, { is_active: isActive }).then((r) => r.data);
export const resetPasswordPengguna = (id) =>
  request('POST', `/pengguna/${id}/reset-password`);
