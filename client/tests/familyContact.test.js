import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateCall, validateNotification } from '../src/validation/family.js';
import { zaloText } from '../src/features/residents/zaloText.js';

describe('family contact forms', () => {
  it('a call to a linked relative needs only the reason and outcome', () => {
    assert.deepEqual(validateCall({ relativeUserId: '5', reason: 'hospital', outcome: 'reached' }), {});
  });

  it('a call to another number needs a name and a valid number', () => {
    const e = validateCall({ reason: 'fall', outcome: 'busy', phone: 'abc' });
    assert.ok(e.contactName);
    assert.ok(e.phone);
    assert.deepEqual(validateCall({ contactName: 'Chị Hạnh', phone: '+1 415 555 0101', reason: 'fall', outcome: 'busy' }), {});
  });

  it('a notification needs a title of at least 5 characters', () => {
    assert.ok(validateNotification({ title: 'Hi' }).title);
    assert.deepEqual(validateNotification({ title: 'Lịch thăm dịp Tết' }), {});
  });

  it('the Zalo text carries the title but never the details', () => {
    const text = zaloText({ kind: 'update', title: 'Lịch thăm dịp Tết', body: 'chi tiết riêng' }, 'https://app.example');
    assert.match(text, /Lịch thăm dịp Tết/);
    assert.match(text, /https:\/\/app\.example\/notifications/);
    assert.doesNotMatch(text, /chi tiết riêng/);
    assert.match(zaloText({ kind: 'urgent', title: 'X' }, ''), /gọi lại trung tâm/);
  });
});
