import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { timeAgo } from '../src/features/notifications/timeAgo.js';

const now = new Date('2026-12-10T15:00:00');

describe('timeAgo', () => {
  it('says "Vừa xong" for under a minute', () => {
    assert.equal(timeAgo('2026-12-10 14:59:30', now), 'Vừa xong');
  });

  it('counts minutes, then hours, on the same day', () => {
    assert.equal(timeAgo('2026-12-10 14:55:00', now), '5 phút trước');
    assert.equal(timeAgo('2026-12-10 12:00:00', now), '3 giờ trước');
  });

  it('says "Hôm qua" with the time for yesterday', () => {
    assert.equal(timeAgo('2026-12-09 08:15:00', now), 'Hôm qua 08:15');
  });

  it('shows the full date for anything older', () => {
    assert.equal(timeAgo('2026-12-01 09:30:00', now), '01/12/2026 09:30');
  });
});
