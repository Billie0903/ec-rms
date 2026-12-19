<?php
declare(strict_types=1);

namespace App\Services;

use App\Config;
use PHPMailer\PHPMailer\PHPMailer;

/**
 * Email through the hosting mailbox (SMTP). Without SMTP settings, nothing is sent and the
 * link is written to the PHP error log instead. Never throws: staff can always copy the link for Zalo.
 */
final class Mail
{
    private static function send(string $to, string $subject, string $text, string $logLine): array
    {
        $smtp = Config::get('smtp');
        if (!$smtp['host']) {
            error_log("[mail disabled] {$logLine}");
            return ['sent' => false];
        }
        try {
            $m = new PHPMailer(true);
            $m->isSMTP();
            $m->Host = $smtp['host'];
            $m->Port = $smtp['port'];
            $m->SMTPSecure = $smtp['port'] === 465 ? PHPMailer::ENCRYPTION_SMTPS : PHPMailer::ENCRYPTION_STARTTLS;
            $m->SMTPAutoTLS = $smtp['port'] !== 465;
            if ($smtp['user']) { $m->SMTPAuth = true; $m->Username = $smtp['user']; $m->Password = $smtp['password']; }
            $m->Timeout = 15;
            $m->CharSet = PHPMailer::CHARSET_UTF8;
            [$fromName, $fromAddress] = self::parseFrom($smtp['from']);
            $m->setFrom($fromAddress, $fromName);
            $m->addAddress($to);
            $m->Subject = $subject;
            $m->Body = $text;
            $m->send();
            return ['sent' => true];
        } catch (\Throwable $e) {
            error_log('Failed to send email: ' . $e->getMessage());
            return ['sent' => false];
        }
    }

    /** "EC-RMS <no-reply@x.vn>" => ['EC-RMS', 'no-reply@x.vn']. */
    private static function parseFrom(string $from): array
    {
        return preg_match('/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/', $from, $m) ? [trim($m[1]), trim($m[2])] : ['', trim($from)];
    }

    public static function activation(string $to, string $fullName, string $link): array
    {
        $h = Config::get('invite_ttl_hours');
        return self::send($to, 'Kích hoạt tài khoản EC-RMS',
            "Xin chào {$fullName},\n\nTrung tâm đã tạo tài khoản cho bạn. Vui lòng mở đường dẫn sau để đặt mật khẩu (hiệu lực {$h} giờ):\n\n{$link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.",
            "Activation link for {$to}: {$link}");
    }

    public static function reset(string $to, string $fullName, string $link): array
    {
        $m = Config::get('reset_ttl_minutes');
        return self::send($to, 'Đặt lại mật khẩu EC-RMS',
            "Xin chào {$fullName},\n\nCó yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Mở đường dẫn sau để đặt mật khẩu mới (hiệu lực {$m} phút, chỉ dùng một lần):\n\n{$link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này: mật khẩu hiện tại vẫn giữ nguyên.",
            "Password reset link for {$to}: {$link}");
    }

    /** Says there is something new, never what: an email preview or lock screen is not private. */
    public static function notification(string $to, string $fullName, bool $urgent): array
    {
        $phone = Config::get('center_phone') ? ' theo số ' . Config::get('center_phone') : '';
        $url = Config::get('client_url') . '/notifications';
        $subject = $urgent ? 'Trung tâm cần liên hệ với gia đình' : 'Bạn có thông báo mới từ trung tâm';
        $text = $urgent
            ? "Xin chào {$fullName},\n\nTrung tâm có thông tin quan trọng về người thân của bạn. Vui lòng gọi trung tâm{$phone} sớm nhất có thể.\n\nBạn cũng có thể đăng nhập để xem thông báo: {$url}"
            : "Xin chào {$fullName},\n\nTrung tâm vừa gửi cho bạn một thông báo mới. Vui lòng đăng nhập để xem: {$url}";
        return self::send($to, $subject, $text, "Notification email for {$to}: {$subject}");
    }
}
