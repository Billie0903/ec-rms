import { api } from './client.js';

export const assignmentsApi = {
  overview: () => api.get('/assignments').then((r) => r.data),
  nurses: () => api.get('/assignments/nurses').then((r) => r.data),
  assignResident: (residentId, data) => api.put(`/residents/${residentId}/primary-nurse`, data).then((r) => r.data),
  assignMany: (data) => api.put('/assignments', data).then((r) => r.data),
  assignRoom: (roomId, data) => api.put(`/rooms/${roomId}/primary-nurse`, data).then((r) => r.data),
};
