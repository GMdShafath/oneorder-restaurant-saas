import axios from 'axios';
import { useAuth } from '../store/auth';

export const API_URL = window.ONEORDER_API_URL || '/api/v1';
export const api = axios.create({ baseURL: API_URL, withCredentials: true, timeout: 30000 });
const ajax = { headers: { 'X-Requested-With': 'OneOrder' } };

let refreshing = null;
/** Single-flight token refresh. Retries once in case another tab rotated the cookie first. */
export function refreshSession() {
  refreshing ||= api.post('/auth/refresh', {}, ajax)
    .catch(async (e) => {
      if (e.response?.status !== 401) throw e;
      await new Promise((r) => setTimeout(r, 600));
      return api.post('/auth/refresh', {}, ajax);
    })
    .then((r) => { useAuth.getState().setSession(r.data); return r.data; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function logout() {
  await api.post('/auth/logout', {}, ajax).catch(() => {});
  useAuth.getState().clear();
}

api.interceptors.request.use((config) => {
  const { token } = useAuth.getState();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(undefined, async (error) => {
  const { config, response } = error;
  if (response?.status === 401 && config && !config.retried && !/\/auth\/(refresh|login|logout)/.test(config.url)) {
    config.retried = true;
    try {
      await refreshSession();
    } catch {
      useAuth.getState().clear();
      throw error;
    }
    return api(config);
  }
  throw error;
});

export const errorMessage = (e) => e?.response?.data?.error?.message
  || (e?.code === 'ERR_NETWORK' ? 'Cannot reach the server. Check your connection.' : e?.message || 'Something went wrong');

export async function download(url, filename, params) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(res.data);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
