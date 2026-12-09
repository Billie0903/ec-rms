// Mirrors server/src/validators/auth.validator.js. Returns { field: message } (empty when valid).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogin({ email, password }) {
  const errors = {};
  if (!EMAIL_RE.test(email.trim())) errors.email = 'Vui lòng nhập email hợp lệ.';
  if (!password) errors.password = 'Vui lòng nhập mật khẩu.';
  return errors;
}

function validatePasswordStrength(password) {
  if (!password || password.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
  if (password.length > 72) return 'Mật khẩu tối đa 72 ký tự.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Mật khẩu cần có cả chữ và số.';
  return null;
}

export function validateActivation({ password, confirmPassword, acceptPrivacy }) {
  const errors = {};
  const passwordError = validatePasswordStrength(password);
  if (passwordError) errors.password = passwordError;
  if (confirmPassword !== password) errors.confirmPassword = 'Mật khẩu nhập lại không khớp.';
  if (!acceptPrivacy) errors.acceptPrivacy = 'Bạn cần đồng ý với thông báo bảo mật để tiếp tục.';
  return errors;
}

export function validateChangePassword({ currentPassword, newPassword, confirmPassword }) {
  const errors = {};
  if (!currentPassword) errors.currentPassword = 'Vui lòng nhập mật khẩu hiện tại.';
  const passwordError = validatePasswordStrength(newPassword);
  if (passwordError) errors.newPassword = passwordError;
  else if (newPassword === currentPassword) errors.newPassword = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  if (confirmPassword !== newPassword) errors.confirmPassword = 'Mật khẩu nhập lại không khớp.';
  return errors;
}
