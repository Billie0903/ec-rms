import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateLogin,
  validateActivation,
  validateChangePassword,
} from '../src/validation/auth.js';

test('validateLogin: returns empty object for valid payload', () => {
  assert.deepEqual(
    validateLogin({ identifier: 'user@example.com', password: 'Password1' }),
    {}
  );
  assert.deepEqual(
    validateLogin({ identifier: '  user@example.com  ', password: 'Password1' }),
    {}
  );
});

test('validateLogin: accepts a phone number written in different ways', () => {
  for (const identifier of ['0912345678', '0912 345 678', '+84912345678']) {
    assert.deepEqual(validateLogin({ identifier, password: 'Password1' }), {});
  }
});

test('validateLogin: returns expected field errors for an invalid identifier and empty password', () => {
  const errors = validateLogin({ identifier: 'not-an-email', password: '' });
  assert.equal(errors.identifier, 'Nhập email hoặc số điện thoại (VD: 0912 345 678).');
  assert.equal(errors.password, 'Vui lòng nhập mật khẩu.');
});

test('validateActivation: returns empty object for valid payload', () => {
  assert.deepEqual(
    validateActivation({
      password: 'Password1',
      confirmPassword: 'Password1',
      acceptPrivacy: true,
    }),
    {}
  );
});

test('validateActivation: returns expected errors for weak password, mismatch, and unchecked acceptPrivacy', () => {
  const shortErrors = validateActivation({
    password: 'Ab1',
    confirmPassword: 'Ab1',
    acceptPrivacy: true,
  });
  assert.equal(shortErrors.password, 'Mật khẩu cần ít nhất 8 ký tự.');

  const longErrors = validateActivation({
    password: `A1${'a'.repeat(71)}`,
    confirmPassword: `A1${'a'.repeat(71)}`,
    acceptPrivacy: true,
  });
  assert.equal(longErrors.password, 'Mật khẩu tối đa 72 ký tự.');

  const noNumberErrors = validateActivation({
    password: 'PasswordOnly',
    confirmPassword: 'PasswordOnly',
    acceptPrivacy: true,
  });
  assert.equal(noNumberErrors.password, 'Mật khẩu cần có cả chữ và số.');

  const noLetterErrors = validateActivation({
    password: '12345678',
    confirmPassword: '12345678',
    acceptPrivacy: true,
  });
  assert.equal(noLetterErrors.password, 'Mật khẩu cần có cả chữ và số.');

  const mismatchAndPrivacyErrors = validateActivation({
    password: 'Password1',
    confirmPassword: 'Password2',
    acceptPrivacy: false,
  });
  assert.equal(mismatchAndPrivacyErrors.password, undefined);
  assert.equal(
    mismatchAndPrivacyErrors.confirmPassword,
    'Mật khẩu nhập lại không khớp.'
  );
  assert.equal(
    mismatchAndPrivacyErrors.acceptPrivacy,
    'Bạn cần đồng ý với thông báo bảo mật để tiếp tục.'
  );
});

test('validateChangePassword: returns empty object for valid payload', () => {
  assert.deepEqual(
    validateChangePassword({
      currentPassword: 'OldPassword1',
      newPassword: 'NewPassword1',
      confirmPassword: 'NewPassword1',
    }),
    {}
  );
});

test('validateChangePassword: returns currentPassword error when empty', () => {
  const errors = validateChangePassword({
    currentPassword: '',
    newPassword: 'NewPassword1',
    confirmPassword: 'NewPassword1',
  });
  assert.equal(errors.currentPassword, 'Vui lòng nhập mật khẩu hiện tại.');
});

test('validateChangePassword: returns newPassword error for weak newPassword', () => {
  const tooShort = validateChangePassword({
    currentPassword: 'OldPassword1',
    newPassword: 'Ab1',
    confirmPassword: 'Ab1',
  });
  assert.equal(tooShort.newPassword, 'Mật khẩu cần ít nhất 8 ký tự.');

  const tooLong = validateChangePassword({
    currentPassword: 'OldPassword1',
    newPassword: `A1${'a'.repeat(71)}`,
    confirmPassword: `A1${'a'.repeat(71)}`,
  });
  assert.equal(tooLong.newPassword, 'Mật khẩu tối đa 72 ký tự.');

  const missingLetter = validateChangePassword({
    currentPassword: 'OldPassword1',
    newPassword: '12345678',
    confirmPassword: '12345678',
  });
  assert.equal(missingLetter.newPassword, 'Mật khẩu cần có cả chữ và số.');

  const missingNumber = validateChangePassword({
    currentPassword: 'OldPassword1',
    newPassword: 'PasswordOnly',
    confirmPassword: 'PasswordOnly',
  });
  assert.equal(missingNumber.newPassword, 'Mật khẩu cần có cả chữ và số.');
});

test('validateChangePassword: returns newPassword error when newPassword matches currentPassword', () => {
  const errors = validateChangePassword({
    currentPassword: 'Password1',
    newPassword: 'Password1',
    confirmPassword: 'Password1',
  });
  assert.equal(errors.newPassword, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
});

test('validateChangePassword: returns confirmPassword error when confirmPassword does not match newPassword', () => {
  const errors = validateChangePassword({
    currentPassword: 'OldPassword1',
    newPassword: 'NewPassword1',
    confirmPassword: 'DifferentPassword1',
  });
  assert.equal(errors.currentPassword, undefined);
  assert.equal(errors.newPassword, undefined);
  assert.equal(errors.confirmPassword, 'Mật khẩu nhập lại không khớp.');
});
