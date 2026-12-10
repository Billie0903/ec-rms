import { api } from './client.js';

const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();

export const dosesApi = {
  /** The day's checklist: { date, today, doses, summary }. nurseId 'me' = my residents. */
  checklist: ({ date, nurseId } = {}) => api.get(`/doses?${qs({ date, nurseId })}`).then((r) => r.data),
  forResident: (residentId, date) => api.get(`/residents/${residentId}/doses?${qs({ date })}`).then((r) => r.data),
  record: (medicationId, body) => api.post(`/medications/${medicationId}/doses`, body).then((r) => r.data),
};
