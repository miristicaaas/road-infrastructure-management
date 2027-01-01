import { request } from '../../core/http.js';

export const getPengaturan = async () => (await request('GET', '/pengaturan')).data;
export const updatePengaturan = async (data) => (await request('PUT', '/pengaturan', data)).data;
export const uploadLogoInstansi = async (file) => {
  const form = new FormData();
  form.append('logo', file);
  return (await request('POST', '/pengaturan/logo', form)).data;
};
