import { api } from './client.js';

const d = (r) => r.data;
const form = (fields) => {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => v != null && fd.append(k, v));
  return fd;
};

export const photosApi = {
  /** Upload or replace a resident's profile photo. Returns the updated resident. */
  setProfilePhoto: (residentId, file) => api.put(`/residents/${residentId}/photo`, form({ photo: file })).then(d),
  removeProfilePhoto: (residentId) => api.delete(`/residents/${residentId}/photo`).then(d),

  /** Account photos. Own photo returns { user }; an Admin changing someone else's returns the user. */
  setMyPhoto: (file) => api.put('/auth/me/photo', form({ photo: file })).then(d),
  removeMyPhoto: () => api.delete('/auth/me/photo').then(d),
  setUserPhoto: (userId, file) => api.put(`/users/${userId}/photo`, form({ photo: file })).then(d),
  removeUserPhoto: (userId) => api.delete(`/users/${userId}/photo`).then(d),

  listUpdates: (residentId) => api.get(`/residents/${residentId}/photo-updates`).then(d),
  createUpdate: (residentId, file, caption) => api.post(`/residents/${residentId}/photo-updates`, form({ photo: file, caption })).then(d),
  updateCaption: (id, caption) => api.patch(`/photo-updates/${id}`, { caption }).then(d),
  deleteUpdate: (id) => api.delete(`/photo-updates/${id}`),
};
