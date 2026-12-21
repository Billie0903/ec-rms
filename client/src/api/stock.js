import { api } from './client.js';
import { download } from './data.js';

const d = (r) => r.data;
const qs = (p = {}) => { const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== '' && v != null && v !== false)).toString(); return s ? `?${s}` : ''; };

/** "Kho thuốc & vật tư": medicine and supplies, by resident (family-brought) or the center's own stock. */
export const stockApi = {
  categories: () => api.get('/stock/categories').then(d),
  createCategory: (body) => api.post('/stock/categories', body).then(d),
  updateCategory: (id, body) => api.patch(`/stock/categories/${id}`, body).then(d),
  items: (includeInactive = false) => api.get(`/stock/items${qs({ includeInactive })}`).then(d),
  createItem: (body) => api.post('/stock/items', body).then(d),
  updateItem: (id, body) => api.patch(`/stock/items/${id}`, body).then(d),

  /** { rows, settings, today }: one row per item for each resident, plus the center's own stock. */
  overview: () => api.get('/stock/overview').then(d),
  batches: (params) => api.get(`/stock/batches${qs(params)}`).then(d),
  receive: (body) => api.post('/stock/receive', body).then(d),
  issue: (body) => api.post('/stock/issue', body).then(d),
  open: (id, body) => api.post(`/stock/batches/${id}/open`, body).then(d),
  count: (id, body) => api.post(`/stock/batches/${id}/count`, body).then(d),
  discard: (id, body) => api.post(`/stock/batches/${id}/discard`, body).then(d),
  returnToFamily: (id, body) => api.post(`/stock/batches/${id}/return`, body).then(d),

  /** Paged: { data, meta }. */
  movements: (params) => api.get(`/stock/movements${qs(params)}`),
  covered: (params) => api.get(`/stock/covered${qs(params)}`).then(d),

  /** { requests, expiring, settings, today } */
  restock: () => api.get('/stock/restock').then(d),
  counts: () => api.get('/stock/counts').then(d),
  logCall: (id, body) => api.post(`/stock/restock/${id}/call`, body).then(d),
  close: (id, body) => api.post(`/stock/restock/${id}/close`, body).then(d),

  matchList: () => api.get('/stock/match').then(d),
  linkMedication: (id, body) => api.put(`/medications/${id}/stock`, body).then(d),

  exportFile: (kind, params = {}) => download(`/stock/export/${kind}${qs(params)}`),
};
