import { ApiError, api } from './client.js';

const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();

/** Download a generated file; API errors come back as JSON and are thrown like other calls. */
export async function download(path) {
  let res;
  try {
    res = await fetch(`/api${path}`, { credentials: 'include' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Không kết nối được máy chủ.');
  }
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const err = json?.error || {};
    throw new ApiError(res.status, err.code || 'UNKNOWN', err.message || 'Đã có lỗi xảy ra.', err.details);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'ec-rms.xlsx';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return name;
}

export const dataApi = {
  exportFile: (kind, { from, to } = {}) => download(`/export/${kind}?${qs({ from, to })}`),
  template: () => download('/import/template'),
  preview: (file) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/import/preview', form).then((r) => r.data);
  },
  commit: (token) => api.post('/import/commit', { token }).then((r) => r.data),
};
