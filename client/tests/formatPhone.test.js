import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatPhone } from '../src/utils/formatPhone.js';

describe('formatPhone', () => {
  it('groups a 10-digit number', () => assert.equal(formatPhone('0912345678'), '0912 345 678'));
  it('shows a dash when empty', () => {
    for (const phone of [null, undefined, '']) assert.equal(formatPhone(phone), '—');
  });
  it('preserves other phone formats', () => {
    for (const phone of ['+84912345678', '0912 345 678', '1234567890', '091234567']) {
      assert.equal(formatPhone(phone), phone);
    }
  });
});
