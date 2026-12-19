<?php
declare(strict_types=1);

namespace App;

/**
 * Just enough of the ZIP format for .xlsx files, using only zlib (always in PHP).
 * Shared hosting and XAMPP often have the zip extension turned off, so this does not need it.
 */
final class Zip
{
    /** Uncompressed size limit while reading, against "zip bombs". */
    public const MAX_TOTAL = 60 * 1024 * 1024;

    /** @param array<string, string> $files path => contents */
    public static function create(array $files): string
    {
        $out = '';
        $central = '';
        [$time, $date] = self::dosTime();
        foreach ($files as $name => $data) {
            $crc = crc32($data);
            $packed = gzdeflate($data, 6);
            $offset = strlen($out);
            $head = pack('vvvvvVVVvv', 20, 0x0800, 8, $time, $date, $crc, strlen($packed), strlen($data), strlen($name), 0);
            $out .= "PK\x03\x04" . $head . $name . $packed;
            $central .= "PK\x01\x02" . pack('vvvvvvVVVvvvvvVV', 20, 20, 0x0800, 8, $time, $date, $crc, strlen($packed), strlen($data),
                strlen($name), 0, 0, 0, 0, 0, $offset) . $name;
        }
        $count = count($files);
        return $out . $central . "PK\x05\x06" . pack('vvvvVVv', 0, 0, $count, $count, strlen($central), strlen($out), 0);
    }

    /**
     * All files in the archive (path => contents). Throws \RuntimeException for anything
     * that is not a readable ZIP (stored or deflated entries only, as Excel writes them).
     * @return array<string, string>
     */
    public static function read(string $zip): array
    {
        $eocd = strrpos($zip, "PK\x05\x06");
        if ($eocd === false || strlen($zip) - $eocd < 22) throw new \RuntimeException('Not a ZIP file.');
        $e = unpack('vdisk/vcdDisk/vcountHere/vcount/VcdSize/VcdOffset', substr($zip, $eocd + 4, 16));
        $pos = $e['cdOffset'];
        $files = [];
        $total = 0;
        for ($i = 0; $i < $e['count']; $i++) {
            if (substr($zip, $pos, 4) !== "PK\x01\x02") throw new \RuntimeException('Broken ZIP directory.');
            $c = unpack('vmade/vneed/vflags/vmethod/vtime/vdate/Vcrc/VcSize/VuSize/vnameLen/vextraLen/vcommentLen/vdisk/vintAttr/VextAttr/Voffset', substr($zip, $pos + 4, 42));
            $name = substr($zip, $pos + 46, $c['nameLen']);
            $pos += 46 + $c['nameLen'] + $c['extraLen'] + $c['commentLen'];
            if ($c['flags'] & 1) throw new \RuntimeException('Encrypted files are not supported.');
            $total += $c['uSize'];
            if ($total > self::MAX_TOTAL) throw new \RuntimeException('The file is too large once unpacked.');
            $lh = $c['offset'];
            if (substr($zip, $lh, 4) !== "PK\x03\x04") throw new \RuntimeException('Broken ZIP entry.');
            $l = unpack('vnameLen/vextraLen', substr($zip, $lh + 26, 4));
            $raw = substr($zip, $lh + 30 + $l['nameLen'] + $l['extraLen'], $c['cSize']);
            $data = match ($c['method']) {
                0 => $raw,
                8 => @gzinflate($raw, max(1, $c['uSize'])),
                default => throw new \RuntimeException('Unsupported compression.'),
            };
            if ($data === false || strlen($data) !== $c['uSize']) throw new \RuntimeException('Broken ZIP data.');
            if (str_ends_with($name, '/')) continue;
            $files[$name] = $data;
        }
        return $files;
    }

    private static function dosTime(): array
    {
        $t = getdate();
        return [($t['hours'] << 11) | ($t['minutes'] << 5) | intdiv($t['seconds'], 2),
            (($t['year'] - 1980) << 9) | ($t['mon'] << 5) | $t['mday']];
    }
}
