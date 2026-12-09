import { api } from './client.js';

export const roomsApi = {
  overview: () => api.get('/rooms').then((r) => r.data),
  create: (data) => api.post('/rooms', data).then((r) => r.data),
  update: (id, data) => api.patch(`/rooms/${id}`, data).then((r) => r.data),
  updateBed: (id, data) => api.patch(`/beds/${id}`, data).then((r) => r.data),
  saveSettings: (data) => api.put('/settings', data).then((r) => r.data),
  place: (residentId, data) => api.post(`/residents/${residentId}/placement`, data).then((r) => r.data),
  history: (residentId) => api.get(`/residents/${residentId}/placements`).then((r) => r.data),
};
