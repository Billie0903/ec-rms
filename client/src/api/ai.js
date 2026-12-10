import { api } from './client.js';

export const aiApi = {
  /** { enabled, model }: the AI buttons show only when enabled. */
  status: () => api.get('/ai/status').then((r) => r.data),
  /** Each returns { content, cached, generatedAt, model }. */
  staffSummary: (residentId, days) => api.post(`/residents/${residentId}/ai-summary`, { days }).then((r) => r.data),
  weeklyDraft: (residentId, weekStart) => api.post(`/residents/${residentId}/summaries/ai-draft`, { weekStart }).then((r) => r.data),
  familySummary: (residentId) => api.post(`/family/residents/${residentId}/ai-summary`).then((r) => r.data),
};

/** Weekly summaries families read (written by staff, optionally from an AI draft). */
export const summariesApi = {
  list: (residentId) => api.get(`/residents/${residentId}/summaries`).then((r) => r.data),
  create: (residentId, body) => api.post(`/residents/${residentId}/summaries`, body).then((r) => r.data),
  update: (id, body) => api.put(`/summaries/${id}`, body).then((r) => r.data),
};
