import { api } from './client.js';

/** Weekly summaries families read (written by staff). */
export const summariesApi = {
  list: (residentId) => api.get(`/residents/${residentId}/summaries`).then((r) => r.data),
  create: (residentId, body) => api.post(`/residents/${residentId}/summaries`, body).then((r) => r.data),
  update: (id, body) => api.put(`/summaries/${id}`, body).then((r) => r.data),
};
