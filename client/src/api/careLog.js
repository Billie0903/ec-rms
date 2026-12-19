import { api } from './client.js';

const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();

export const careLogApi = {
  /** { from, to, today, canSeeAll, user, staff, summary, gaps, items, truncated } */
  get: ({ userId, from, to, type } = {}) => api.get(`/care-log?${qs({ userId, from, to, type: type === 'all' ? '' : type })}`).then((r) => r.data),
};
