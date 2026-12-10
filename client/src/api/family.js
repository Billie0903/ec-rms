import { api } from './client.js';

/** Staff: phoning and writing to a resident's family. */
export const familyContactApi = {
  /** { contacts, calls }: contacts are sorted emergency contacts first. */
  calls: (residentId) => api.get(`/residents/${residentId}/calls`).then((r) => r.data),
  logCall: (residentId, body) => api.post(`/residents/${residentId}/calls`, body).then((r) => r.data),
  sent: (residentId) => api.get(`/residents/${residentId}/notifications`).then((r) => r.data),
  /** Returns { id, recipients, emailed }. */
  send: (residentId, body) => api.post(`/residents/${residentId}/notifications`, body).then((r) => r.data),
};

/** Anyone signed in: their own notifications. */
export const notificationsApi = {
  list: ({ page = 1, unread = false } = {}) => api.get(`/notifications?page=${page}${unread ? '&unread=true' : ''}`),
  unreadCount: () => api.get('/notifications/unread-count').then((r) => r.data.unread),
  markRead: (id) => api.post(`/notifications/${id}/read`).then((r) => r.data.unread),
  markAllRead: () => api.post('/notifications/read-all').then((r) => r.data.unread),
};

/** The bell listens for this to refresh its count right away. */
export const NOTIFICATIONS_CHANGED = 'notifications:changed';
export const announceNotificationsChanged = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
