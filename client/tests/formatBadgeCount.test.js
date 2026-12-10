import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatBadgeCount } from '../src/features/notifications/formatBadgeCount.js';

describe('formatBadgeCount', () => {
  it('shows 1 to 9 as they are', () => {
    assert.equal(formatBadgeCount(1), '1');
    assert.equal(formatBadgeCount(9), '9');
  });

  it('shows anything above 9 as 9+', () => {
    assert.equal(formatBadgeCount(10), '9+');
    assert.equal(formatBadgeCount(250), '9+');
  });
});
