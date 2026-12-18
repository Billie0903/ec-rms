<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Config;
use App\Request;

/**
 * Uploaded photos. Every upload is resized and re-encoded as JPEG with GD, which also
 * drops EXIF data (GPS location, camera details); anything that is not a real image fails here.
 */
final class Images
{
    public const MAX_UPLOAD_MB = 10;
    private const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
    private const MAX_PIXELS = 50_000_000;

    private static function bad(string $message): ApiError
    {
        return ApiError::badRequest($message, [['field' => 'photo', 'message' => $message]]);
    }

    /** The upload in the "photo" field, checked like the Node app's multer setup. Returns its temp path. */
    public static function uploadedFile(Request $req): string
    {
        $files = $req->files;
        $f = $files['photo'] ?? null;
        if (!$f && $files) throw self::bad('The upload could not be read. Send one photo in the "photo" field.');
        if (!$f) throw self::bad('Choose a photo to upload.');
        $error = $f['error'] ?? UPLOAD_ERR_NO_FILE;
        if (is_array($error)) throw self::bad('The upload could not be read. Send one photo in the "photo" field.');
        if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE || ($f['size'] ?? 0) > self::MAX_UPLOAD_MB * 1024 * 1024) {
            throw self::bad('The photo is too large. The limit is ' . self::MAX_UPLOAD_MB . ' MB.');
        }
        if ($error === UPLOAD_ERR_NO_FILE) throw self::bad('Choose a photo to upload.');
        if ($error !== UPLOAD_ERR_OK) throw self::bad('The upload could not be read. Send one photo in the "photo" field.');
        if (!in_array(strtolower($f['type'] ?? ''), self::ALLOWED, true)) throw self::bad('Only JPG, PNG or WebP images are allowed.');
        return $f['tmp_name'];
    }

    /** Resize, re-encode and store. preset 'profile' = 480x480 square crop; 'update' = fit inside 1600x1600. */
    public static function save(string $tmpPath, string $preset): string
    {
        $img = self::load($tmpPath) ?? throw self::bad('This file could not be read as an image.');
        $w = imagesx($img);
        $h = imagesy($img);
        if ($preset === 'profile') {
            $side = min($w, $h);
            $out = imagecreatetruecolor(480, 480);
            imagecopyresampled($out, $img, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), 480, 480, $side, $side);
        } else {
            $scale = min(1, 1600 / max($w, $h));
            $nw = max(1, (int) round($w * $scale));
            $nh = max(1, (int) round($h * $scale));
            $out = imagecreatetruecolor($nw, $nh);
            imagecopyresampled($out, $img, 0, 0, 0, 0, $nw, $nh, $w, $h);
        }
        imagedestroy($img);
        $fileName = $preset . '-' . self::uuid() . '.jpg';
        $dir = Config::get('upload_dir');
        if (!is_dir($dir)) mkdir($dir, 0750, true);
        imageinterlace($out, true);
        $ok = imagejpeg($out, self::path($fileName), 82);
        imagedestroy($out);
        if (!$ok) throw new \RuntimeException('Could not save the photo.');
        return $fileName;
    }

    /** Decode any allowed image, upright (EXIF orientation applied), on a white background. */
    private static function load(string $path): ?\GdImage
    {
        $info = @getimagesize($path);
        if (!$info || $info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > self::MAX_PIXELS) return null;
        $src = match ($info[2]) {
            IMAGETYPE_JPEG => @imagecreatefromjpeg($path),
            IMAGETYPE_PNG => @imagecreatefrompng($path),
            IMAGETYPE_WEBP => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($path) : false,
            default => false,
        };
        if (!$src) return null;
        // Flatten transparency onto white (JPEG has no alpha).
        $img = imagecreatetruecolor(imagesx($src), imagesy($src));
        imagefill($img, 0, 0, imagecolorallocate($img, 255, 255, 255));
        imagecopy($img, $src, 0, 0, 0, 0, imagesx($src), imagesy($src));
        imagedestroy($src);
        if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
            $o = (int) ((@exif_read_data($path)['Orientation'] ?? 1));
            if (in_array($o, [2, 4, 5, 7], true)) imageflip($img, IMG_FLIP_HORIZONTAL);
            $angle = match ($o) { 3, 4 => 180, 5, 6 => -90, 7, 8 => 90, default => 0 };
            if ($angle) $img = imagerotate($img, $angle, 0);
        }
        return $img;
    }

    /** Absolute path of a stored file. basename() keeps a bad value from leaving the folder. */
    public static function path(string $fileName): string
    {
        return rtrim(Config::get('upload_dir'), '/') . '/' . basename($fileName);
    }

    public static function delete(?string $fileName): void
    {
        if ($fileName) @unlink(self::path($fileName));
    }

    private static function uuid(): string
    {
        $b = random_bytes(16);
        $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
        $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
    }
}
