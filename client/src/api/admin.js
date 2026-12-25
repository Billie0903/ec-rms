import { api } from './client.js';

const d = (r) => r.data;
const qs = (p) => { const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== '' && v != null)).toString(); return s ? `?${s}` : ''; };

export const adminApi = {
  listUsers: (params = {}) => api.get(`/users${qs(params)}`).then(d),
  /** Relative accounts only; open to Admin and Office for linking. */
  listRelativeAccounts: (params = {}) => api.get(`/users/relatives${qs(params)}`).then(d),
  createUser: (body) => api.post('/users', body).then(d),
  updateUser: (id, body) => api.patch(`/users/${id}`, body).then(d),
  /** Owner only: remove an account that was never activated. */
  deleteUser: (id) => api.delete(`/users/${id}`),
  /** Office and other Admins ask; the Owner sees the list and deletes or refuses. */
  listDeleteRequests: () => api.get('/users/delete-requests').then(d),
  requestDelete: (id, reason) => api.post(`/users/${id}/delete-request`, { reason }),
  clearDeleteRequest: (id) => api.delete(`/users/${id}/delete-request`),
  resendInvite: (id) => api.post(`/users/${id}/resend-invite`).then(d),
  /** A one-time password reset link to send by Zalo. Office may use relativeResetLink for relatives. */
  resetLink: (id) => api.post(`/users/${id}/reset-link`).then(d),
  relativeResetLink: (id) => api.post(`/users/relatives/${id}/reset-link`).then(d),

  listRelatives: (residentId) => api.get(`/residents/${residentId}/relatives`).then(d),
  linkRelative: (residentId, body) => api.post(`/residents/${residentId}/relatives`, body).then(d),
  updateLink: (linkId, body) => api.patch(`/resident-relatives/${linkId}`, body).then(d),

  /** The "Phân quyền" board. */
  getPermissions: () => api.get('/permissions').then(d),
  setPermission: (body) => api.put('/permissions', body).then(d),
  resetPermissions: (role) => api.post('/permissions/reset', role ? { role } : {}).then(d),

  listAudit: (params) => api.get(`/audit-logs${qs(params)}`),
};

export const familyApi = {
  list: () => api.get('/family/residents').then(d),
  get: (id) => api.get(`/family/residents/${id}`).then(d),
};
