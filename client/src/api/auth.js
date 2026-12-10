import { api } from './client.js';

export const authApi = {
  me: () => api.get('/auth/me').then((r) => r.data.user),
  /** identifier: an email or a phone number. */
  login: (identifier, password) => api.post('/auth/login', { identifier, password }).then((r) => r.data.user),
  logout: () => api.post('/auth/logout'),
  checkInvite: (token) => api.get(`/auth/invites/${encodeURIComponent(token)}`).then((r) => r.data),
  activate: (payload) => api.post('/auth/activate', payload).then((r) => r.data.user),
  changePassword: (payload) => api.post('/auth/change-password', payload),
  forgotPassword: (identifier) => api.post('/auth/forgot-password', { identifier }).then((r) => r.data),
  checkReset: (token) => api.get(`/auth/reset/${encodeURIComponent(token)}`).then((r) => r.data),
  resetPassword: (payload) => api.post('/auth/reset-password', payload).then((r) => r.data.user),
};
