import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mondayOf, validateSummary } from '../src/validation/summary.js';

describe('weekly summary form', () => {
  it('needs a week and at least 10 characters', () => {
    assert.ok(validateSummary({ weekStart: '', content: 'ngắn' }).weekStart);
    assert.ok(validateSummary({ weekStart: '2026-12-07', content: 'ngắn' }).content);
    assert.deepEqual(validateSummary({ weekStart: '2026-12-07', content: 'Cụ ăn ngủ tốt cả tuần.' }), {});
  });

  it('starts the week on Monday', () => {
    assert.equal(mondayOf(new Date(2026, 11, 10)), '2026-12-07'); // a Thursday
    assert.equal(mondayOf(new Date(2026, 11, 13)), '2026-12-07'); // Sunday belongs to the same week
    assert.equal(mondayOf(new Date(2026, 11, 7)), '2026-12-07');
  });
});
