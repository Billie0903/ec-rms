import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const transporter = env.smtp.host
  ? nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.password } : undefined,
  })
  : null;

/**
 * Send the activation link by email. Without SMTP settings (development),
 * the link is printed to the server console instead. Never throws: the Admin
 * can always copy the link from the screen and send it by Zalo.
 */
export async function sendActivationEmail({ to, fullName, link }) {
  if (!transporter) {
    console.log(`[mail disabled] Activation link for ${to}: ${link}`);
    return { sent: false };
  }
  try {
    await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject: 'Kích hoạt tài khoản EC-RMS',
      text: `Xin chào ${fullName},\n\nTrung tâm đã tạo tài khoản cho bạn. Vui lòng mở đường dẫn sau để đặt mật khẩu (hiệu lực ${env.inviteTtlHours} giờ):\n\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`,
    });
    return { sent: true };
  } catch (err) {
    console.error('Failed to send activation email:', err.message);
    return { sent: false };
  }
}

/** Send a password reset link. Same rules as above: never throws, prints the link without SMTP. */
export async function sendResetEmail({ to, fullName, link }) {
  if (!transporter) {
    console.log(`[mail disabled] Password reset link for ${to}: ${link}`);
    return { sent: false };
  }
  try {
    await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject: 'Đặt lại mật khẩu EC-RMS',
      text: `Xin chào ${fullName},\n\nCó yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Mở đường dẫn sau để đặt mật khẩu mới (hiệu lực ${env.resetTtlMinutes} phút, chỉ dùng một lần):\n\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này: mật khẩu hiện tại vẫn giữ nguyên.`,
    });
    return { sent: true };
  } catch (err) {
    console.error('Failed to send reset email:', err.message);
    return { sent: false };
  }
}

/**
 * Tell a relative there is something new, without saying what: an email preview or
 * lock screen is not private. Urgent ones ask them to phone the center.
 */
export async function sendNotificationEmail({ to, fullName, urgent }) {
  const phone = env.centerPhone ? ` theo số ${env.centerPhone}` : '';
  const subject = urgent ? 'Trung tâm cần liên hệ với gia đình' : 'Bạn có thông báo mới từ trung tâm';
  const text = urgent
    ? `Xin chào ${fullName},\n\nTrung tâm có thông tin quan trọng về người thân của bạn. Vui lòng gọi trung tâm${phone} sớm nhất có thể.\n\nBạn cũng có thể đăng nhập để xem thông báo: ${env.clientUrl}/notifications`
    : `Xin chào ${fullName},\n\nTrung tâm vừa gửi cho bạn một thông báo mới. Vui lòng đăng nhập để xem: ${env.clientUrl}/notifications`;
  if (!transporter) {
    console.log(`[mail disabled] Notification email for ${to}: ${subject}`);
    return { sent: false };
  }
  try {
    await transporter.sendMail({ from: env.smtp.from, to, subject, text });
    return { sent: true };
  } catch (err) {
    console.error('Failed to send notification email:', err.message);
    return { sent: false };
  }
}
