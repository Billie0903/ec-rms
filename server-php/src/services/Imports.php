<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Config;
use App\Db;
use App\Labels as L;
use App\Models\RoomModel;
use App\Util;
use App\V;
use App\Validators\CareRules;
use App\Validators\ResidentRules;
use App\Xlsx;

/**
 * Importing the center's first records from a spreadsheet (Admin and head nurse):
 * residents (with their bed), allergies, conditions and medicines.
 *
 *   1. Download the template (Excel, one sheet per kind, drop-down lists, an instructions sheet).
 *   2. Upload the filled file: nothing is saved; every row is checked and the preview lists
 *      problems by sheet and row number.
 *   3. Confirm: everything is saved in one transaction, or nothing is.
 *
 * Rows in the other sheets point to a resident by the "Mã tạm" (temporary code) of a row in
 * the residents sheet, or by the code of a resident already in the app (RS-0001).
 * A CSV file (UTF-8) holds one sheet; the kind is recognised from its headers.
 */
final class Imports
{
    public const MAX_BYTES = 5 * 1024 * 1024;
    private const MAX_ROWS = 2000;
    private const TTL = 3600;

    /** kind => sheet title, columns: key => [header, required, width, list, note] */
    public static function sheets(): array
    {
        return [
            'residents' => ['title' => 'Người cao tuổi', 'columns' => [
                'code' => ['Mã tạm', true, 10, null, 'Tự đặt, ví dụ NCT01. Dùng ở các trang khác để chỉ người này.'],
                'fullName' => ['Họ và tên', true, 24],
                'dateOfBirth' => ['Ngày sinh', true, 12, null, 'Ngày/tháng/năm, ví dụ 05/03/1940.'],
                'gender' => ['Giới tính', true, 10, array_values(L::GENDER)],
                'admissionDate' => ['Ngày vào', true, 12],
                'bed' => ['Giường', false, 10, null, 'Mã giường như trong trang Phòng & giường, ví dụ A101-1. Để trống nếu chưa xếp.'],
                'mobilityLevel' => ['Đi lại', false, 18, array_values(L::MOBILITY)],
                'fallRisk' => ['Nguy cơ té ngã', false, 14, array_values(L::FALL_RISK)],
                'dietNotes' => ['Chế độ ăn', false, 24],
                'cognitiveStatus' => ['Nhận thức', false, 20],
                'primaryDoctor' => ['Bác sĩ chính', false, 18],
                'preferredHospital' => ['Bệnh viện ưu tiên', false, 20],
            ]],
            'allergies' => ['title' => 'Dị ứng', 'columns' => [
                'resident' => ['Mã người cao tuổi', true, 14, null, 'Mã tạm ở trang Người cao tuổi, hoặc mã hồ sơ có sẵn (RS-0001).'],
                'allergen' => ['Chất gây dị ứng', true, 24],
                'type' => ['Loại', true, 12, array_values(L::ALLERGY_TYPE)],
                'reaction' => ['Phản ứng', false, 28],
                'severity' => ['Mức độ', false, 12, array_values(L::SEVERITY)],
            ]],
            'conditions' => ['title' => 'Bệnh lý', 'columns' => [
                'resident' => ['Mã người cao tuổi', true, 14],
                'name' => ['Tên bệnh', true, 26],
                'sinceDate' => ['Từ ngày', false, 12],
                'notes' => ['Ghi chú', false, 30],
            ]],
            'medications' => ['title' => 'Thuốc', 'columns' => [
                'resident' => ['Mã người cao tuổi', true, 14],
                'name' => ['Tên thuốc', true, 22],
                'dosage' => ['Liều lượng', true, 14, null, 'Ví dụ 500 mg, 1 viên.'],
                'route' => ['Đường dùng', false, 12, array_values(L::ROUTE)],
                'timesOfDay' => ['Giờ dùng', true, 16, null, 'Các giờ cách nhau bằng dấu phẩy, ví dụ 08:00, 20:00.'],
                'instructions' => ['Hướng dẫn', false, 26],
                'startDate' => ['Bắt đầu', true, 12],
                'endDate' => ['Kết thúc', false, 12],
                'prescribedBy' => ['Người kê đơn', false, 18],
            ]],
        ];
    }

    // ---------- Template ----------

    /** @return array{0: string, 1: string} */
    public static function template(): array
    {
        $sheets = self::sheets();
        $help = [
            ['Mẫu nhập dữ liệu ban đầu: EC-RMS'],
            ['Cách dùng'],
            ['1. Mỗi trang là một loại dữ liệu: Người cao tuổi, Dị ứng, Bệnh lý, Thuốc. Có thể để trống trang không cần.'],
            ['2. Không đổi tên trang và không đổi dòng tiêu đề (dòng 1). Cột có dấu * là bắt buộc.'],
            ['3. Ở trang Người cao tuổi, mỗi người một dòng với một Mã tạm tự đặt (NCT01, NCT02...).'],
            ['4. Ở các trang khác, cột "Mã người cao tuổi" ghi Mã tạm đó, hoặc mã hồ sơ của người đã có trong ứng dụng (ví dụ RS-0001).'],
            ['5. Ngày ghi dạng ngày/tháng/năm (05/03/1940). Giờ dùng thuốc ghi dạng 08:00, 20:00.'],
            ['6. Cột có danh sách chọn (Giới tính, Đi lại...): bấm vào ô để chọn.'],
            ['7. Tải tệp lên ở trang "Nhập / xuất Excel". Ứng dụng kiểm tra từng dòng và chỉ lưu khi bạn bấm Xác nhận; nếu còn dòng lỗi thì không lưu gì cả.'],
            [''],
            ['Các cột'],
        ];
        $titles = [1, 2, 11];
        foreach ($sheets as $s) {
            $help[] = [''];
            $help[] = ["Trang {$s['title']}"];
            $titles[] = count($help);
            foreach ($s['columns'] as $c) {
                $line = '• ' . $c[0] . ($c[1] ? ' *' : '');
                if (!empty($c[3])) $line .= ': chọn ' . implode(', ', $c[3]) . '.';
                if (!empty($c[4])) $line .= (empty($c[3]) ? ': ' : ' ') . $c[4];
                $help[] = [$line];
            }
        }
        $help[] = [''];
        $help[] = ['Lưu ý: tệp này chứa thông tin sức khỏe. Sau khi nhập xong, hãy xóa tệp khỏi máy tính và không gửi qua Zalo hay email cá nhân.'];

        $out = [['name' => 'Hướng dẫn', 'header' => false, 'columns' => [['header' => '', 'width' => 110, 'type' => 'wrap']], 'rows' => $help, 'titles' => $titles]];
        foreach ($sheets as $s) {
            $cols = [];
            foreach ($s['columns'] as $c) $cols[] = ['header' => $c[0] . ($c[1] ? ' *' : ''), 'width' => $c[2], 'list' => $c[3] ?? null, 'format' => 'text'];
            $out[] = ['name' => $s['title'], 'columns' => $cols, 'rows' => []];
        }
        return ['mau-nhap-du-lieu-ec-rms.xlsx', Xlsx::build($out)];
    }

    // ---------- Preview ----------

    public static function preview(array $file, array $actor): array
    {
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            $big = in_array($file['error'] ?? null, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true);
            throw ApiError::badRequest($big ? 'The file is too large (at most 5 MB).' : 'Choose a file.', [['field' => 'file', 'message' => $big ? 'Tệp quá lớn (tối đa 5 MB).' : 'Hãy chọn tệp Excel hoặc CSV.']]);
        }
        if (($file['size'] ?? 0) > self::MAX_BYTES) throw ApiError::badRequest('The file is too large (at most 5 MB).', [['field' => 'file', 'message' => 'Tệp quá lớn (tối đa 5 MB).']]);
        $bytes = (string) file_get_contents($file['tmp_name']);
        $tables = self::readTables($bytes, (string) ($file['name'] ?? ''));

        $sheets = self::sheets();
        $fileErrors = [];
        $parsed = [];
        foreach ($sheets as $kind => $def) {
            if (!isset($tables[$kind])) continue;
            [$rows, $missing] = self::mapColumns($tables[$kind], $def['columns']);
            if ($missing) {
                $fileErrors[] = "Trang {$def['title']}: thiếu cột " . implode(', ', $missing) . '.';
                continue;
            }
            if (count($rows) > self::MAX_ROWS) {
                $fileErrors[] = "Trang {$def['title']}: tối đa " . self::MAX_ROWS . ' dòng mỗi lần nhập.';
                continue;
            }
            $parsed[$kind] = $rows;
        }
        if (!$parsed && !$fileErrors) $fileErrors[] = 'Không tìm thấy dữ liệu. Hãy dùng tệp mẫu và giữ nguyên tên trang và dòng tiêu đề.';

        $ctx = ['codes' => [], 'beds' => [], 'placements' => 0];
        $result = [];
        foreach (['residents', 'allergies', 'conditions', 'medications'] as $kind) {
            if (!isset($parsed[$kind])) continue;
            $result[$kind] = [];
            foreach ($parsed[$kind] as $row) {
                $result[$kind][] = match ($kind) {
                    'residents' => self::checkResidents($row, $ctx),
                    'allergies' => self::checkAllergies($row, $ctx),
                    'conditions' => self::checkConditions($row, $ctx),
                    'medications' => self::checkMedications($row, $ctx),
                };
            }
        }
        // Licensed capacity: people placed now + new placements.
        if ($ctx['placements'] > 0) {
            $cap = (int) RoomModel::getSettings()['licensedCapacity'];
            $now = RoomModel::countCurrentPlacements();
            if ($now + $ctx['placements'] > $cap) {
                $fileErrors[] = "Trung tâm đang có {$now} người, tệp xếp thêm {$ctx['placements']} người: vượt công suất {$cap} người theo giấy phép.";
            }
        }

        $out = [];
        $errorRows = 0;
        $toSave = 0;
        foreach ($result as $kind => $rows) {
            $counts = ['ok' => 0, 'error' => 0, 'skip' => 0];
            foreach ($rows as $r) $counts[$r['status']]++;
            $errorRows += $counts['error'];
            $toSave += $counts['ok'];
            $out[] = ['kind' => $kind, 'title' => $sheets[$kind]['title'], 'counts' => $counts,
                'rows' => array_map(fn ($r) => array_diff_key($r, ['data' => 1]), $rows)];
        }
        $canImport = !$fileErrors && $errorRows === 0 && $toSave > 0;

        $token = null;
        if ($canImport) {
            $token = bin2hex(random_bytes(16));
            self::store($token, ['userId' => (int) $actor['id'], 'expires' => time() + self::TTL, 'file' => (string) ($file['name'] ?? ''), 'rows' => $result]);
        }
        return ['fileName' => (string) ($file['name'] ?? ''), 'errors' => $fileErrors, 'sheets' => $out, 'errorRows' => $errorRows,
            'toSave' => $toSave, 'canImport' => $canImport, 'token' => $token];
    }

    // ---------- Commit ----------

    public static function commit(string $token, array $actor, string $ip): array
    {
        $saved = self::load($token);
        if (!$saved || $saved['userId'] !== (int) $actor['id'] || $saved['expires'] < time()) {
            throw ApiError::gone('This preview has expired. Upload the file again.');
        }
        $rows = $saved['rows'];
        $counts = Db::transaction(function () use ($rows, $actor, $ip) {
            $ids = [];
            $counts = ['residents' => 0, 'placements' => 0, 'allergies' => 0, 'conditions' => 0, 'medications' => 0];
            foreach ($rows['residents'] ?? [] as $r) {
                if ($r['status'] !== 'ok') continue;
                $created = Residents::create($r['data']['resident'], $actor, $ip);
                $ids[$r['data']['code']] = (int) $created['id'];
                $counts['residents']++;
                if ($r['data']['bedId']) {
                    try {
                        Rooms::place((int) $created['id'], ['bedId' => $r['data']['bedId'], 'acknowledgeGenderMix' => true, 'note' => 'Nhập từ Excel'], $actor, $ip);
                    } catch (ApiError $e) {
                        throw ApiError::conflict("Dòng {$r['row']}: không xếp được giường {$r['values']['bed']} ({$e->getMessage()}). Không có gì được lưu.");
                    }
                    $counts['placements']++;
                }
            }
            $rid = fn (array $r) => $r['data']['residentId'] ?? $ids[$r['data']['code']] ?? throw new \LogicException('Unknown resident in import.');
            foreach ($rows['allergies'] ?? [] as $r) if ($r['status'] === 'ok') { Care::createAllergy($rid($r), $r['data']['payload'], $actor, $ip); $counts['allergies']++; }
            foreach ($rows['conditions'] ?? [] as $r) if ($r['status'] === 'ok') { Care::createCondition($rid($r), $r['data']['payload'], $actor, $ip); $counts['conditions']++; }
            foreach ($rows['medications'] ?? [] as $r) if ($r['status'] === 'ok') { Care::createMedication($rid($r), $r['data']['payload'], $actor, $ip); $counts['medications']++; }
            Audit::record((int) $actor['id'], 'data.import', 'import', null, after: $counts, ip: $ip);
            return $counts;
        });
        self::forget($token);
        return $counts;
    }

    // ---------- Reading the file ----------

    /** kind => list of rows (each a list of cells, first row = headers). */
    private static function readTables(string $bytes, string $name): array
    {
        $isZip = str_starts_with($bytes, "PK\x03\x04");
        $tables = [];
        if ($isZip) {
            try {
                $book = Xlsx::read($bytes);
            } catch (\RuntimeException $e) {
                throw ApiError::badRequest('The file could not be read.', [['field' => 'file', 'message' => 'Không đọc được tệp Excel. Hãy lưu lại dạng .xlsx (Excel Workbook) rồi thử lại.']]);
            }
            foreach ($book as $sheet) {
                $kind = self::kindByTitle($sheet['name']) ?? self::kindByHeaders($sheet['rows']);
                if ($kind && !isset($tables[$kind])) $tables[$kind] = $sheet['rows'];
            }
            return $tables;
        }
        if (preg_match('/\.(xls|ods)$/i', $name) || str_starts_with($bytes, "\xD0\xCF\x11\xE0")) {
            throw ApiError::badRequest('Unsupported file.', [['field' => 'file', 'message' => 'Tệp .xls (Excel cũ) chưa được hỗ trợ. Trong Excel chọn Lưu thành → Excel Workbook (.xlsx).']]);
        }
        $rows = self::readCsv($bytes);
        $kind = self::kindByHeaders($rows);
        if (!$kind) {
            throw ApiError::badRequest('Unknown columns.', [['field' => 'file', 'message' => 'Không nhận ra các cột của tệp CSV. Hãy dùng đúng dòng tiêu đề như trong tệp mẫu.']]);
        }
        return [$kind => $rows];
    }

    private static function readCsv(string $bytes): array
    {
        if (str_starts_with($bytes, "\xEF\xBB\xBF")) $bytes = substr($bytes, 3);
        elseif (str_starts_with($bytes, "\xFF\xFE") || str_starts_with($bytes, "\xFE\xFF")) {
            $bytes = (string) mb_convert_encoding(substr($bytes, 2), 'UTF-8', str_starts_with($bytes, "\xFF\xFE") ? 'UTF-16LE' : 'UTF-16BE');
        }
        if (!mb_check_encoding($bytes, 'UTF-8')) {
            throw ApiError::badRequest('The CSV file is not UTF-8.', [['field' => 'file', 'message' => 'Tệp CSV không ở dạng UTF-8 nên tiếng Việt bị lỗi. Trong Excel chọn Lưu thành → CSV UTF-8, hoặc tải lên tệp .xlsx.']]);
        }
        $lines = preg_split('/\r\n|\n|\r/', $bytes) ?: [];
        $first = $lines[0] ?? '';
        $sep = substr_count($first, ';') > substr_count($first, ',') ? ';' : (substr_count($first, "\t") > substr_count($first, ',') ? "\t" : ',');
        $rows = [];
        $h = fopen('php://memory', 'r+');
        fwrite($h, $bytes);
        rewind($h);
        while (($row = fgetcsv($h, 0, $sep, '"', '')) !== false) {
            if ($row === [null]) { $rows[] = []; continue; }
            $rows[] = $row;
            if (count($rows) > self::MAX_ROWS + 10) break;
        }
        fclose($h);
        return $rows;
    }

    private static function kindByTitle(string $title): ?string
    {
        $t = L::fold($title);
        foreach (self::sheets() as $kind => $s) if (L::fold($s['title']) === $t) return $kind;
        return null;
    }

    /** Recognise a sheet by its first column headers. */
    private static function kindByHeaders(array $rows): ?string
    {
        foreach (array_slice($rows, 0, 5) as $row) {
            $headers = array_map(fn ($h) => self::header((string) $h), $row);
            foreach (self::sheets() as $kind => $s) {
                $required = array_map(fn ($c) => self::header($c[0]), array_filter($s['columns'], fn ($c) => $c[1]));
                if (!array_diff($required, $headers)) return $kind;
            }
        }
        return null;
    }

    private static function header(string $h): string
    {
        return L::fold(trim(preg_replace('/\*|\([^)]*\)/u', '', $h) ?? $h));
    }

    /**
     * Find the header row (within the first 5 rows) and turn the rows below it into
     * ['row' => spreadsheet row number, 'cells' => key => value]. Empty rows are skipped.
     * @return array{0: array, 1: string[]} rows, missing required column names
     */
    private static function mapColumns(array $rows, array $columns): array
    {
        $wanted = [];
        foreach ($columns as $key => $c) $wanted[self::header($c[0])] = $key;
        $headerAt = null;
        $map = [];
        foreach (array_slice($rows, 0, 5, true) as $i => $row) {
            $found = [];
            foreach ($row as $col => $h) if (isset($wanted[self::header((string) $h)])) $found[$wanted[self::header((string) $h)]] = $col;
            if (count($found) > count($map)) { $map = $found; $headerAt = $i; }
        }
        $missing = [];
        foreach ($columns as $key => $c) if ($c[1] && !isset($map[$key])) $missing[] = $c[0];
        if ($headerAt === null || $missing) return [[], $missing ?: array_map(fn ($c) => $c[0], array_filter($columns, fn ($c) => $c[1]))];

        $out = [];
        foreach ($rows as $i => $row) {
            if ($i <= $headerAt) continue;
            $cells = [];
            foreach ($map as $key => $col) {
                $v = $row[$col] ?? null;
                if (is_string($v)) { $v = trim(preg_replace('/\s+/u', ' ', $v) ?? $v); if ($v === '') $v = null; }
                $cells[$key] = $v;
            }
            if (array_filter($cells, fn ($v) => $v !== null) === []) continue;
            $out[] = ['row' => $i + 1, 'cells' => $cells];
        }
        return [$out, []];
    }

    // ---------- Checking each row ----------

    private static function result(array $r, array $values, array $errors, array $warnings, ?array $data, bool $skip = false): array
    {
        return ['row' => $r['row'], 'values' => $values, 'status' => $errors ? 'error' : ($skip ? 'skip' : 'ok'),
            'errors' => array_values(array_unique($errors)), 'warnings' => array_values(array_unique($warnings)), 'data' => $errors || $skip ? null : $data];
    }

    private static function checkResidents(array $r, array &$ctx): array
    {
        $c = $r['cells'];
        $errors = [];
        $warnings = [];
        $code = $c['code'] === null ? null : mb_strtoupper((string) $c['code']);
        if ($code === null) $errors[] = 'Thiếu Mã tạm.';
        elseif (isset($ctx['codes'][$code])) $errors[] = "Mã tạm {$code} bị trùng với dòng {$ctx['codes'][$code]['row']}.";
        elseif (preg_match('/^RS-\d+$/', $code) && Db::value('SELECT id FROM residents WHERE resident_code = ?', [$code])) $errors[] = "Mã {$code} là mã của hồ sơ đã có. Hãy đặt Mã tạm khác (ví dụ NCT01).";

        $payload = [
            'fullName' => $c['fullName'],
            'dateOfBirth' => self::date($c['dateOfBirth'], 'Ngày sinh', $errors, true),
            'gender' => self::choice(L::GENDER, $c['gender'], 'Giới tính', $errors, true),
            'admissionDate' => self::date($c['admissionDate'], 'Ngày vào', $errors, true),
            'mobilityLevel' => self::choice(L::MOBILITY, $c['mobilityLevel'], 'Đi lại', $errors) ?? 'independent',
            'fallRisk' => self::choice(L::FALL_RISK, $c['fallRisk'], 'Nguy cơ té ngã', $errors) ?? 'low',
            'dietNotes' => $c['dietNotes'], 'cognitiveStatus' => $c['cognitiveStatus'],
            'primaryDoctor' => $c['primaryDoctor'], 'preferredHospital' => $c['preferredHospital'],
        ];
        if ($c['fullName'] === null) $errors[] = 'Thiếu Họ và tên.';
        $valid = $errors ? null : self::validate(ResidentRules::resident(), array_map(fn ($v) => is_string($v) || $v === null ? $v : (string) $v, $payload), $errors);

        if ($valid) {
            $dup = Db::one("SELECT resident_code AS code FROM residents WHERE full_name = ? AND date_of_birth = ? AND status <> 'archived' LIMIT 1", [$valid['fullName'], $valid['dateOfBirth']]);
            if ($dup) $errors[] = "Đã có hồ sơ {$dup['code']} cùng họ tên và ngày sinh.";
            foreach ($ctx['codes'] as $other) {
                if ($other['key'] === L::fold($valid['fullName']) . '|' . $valid['dateOfBirth']) $errors[] = "Trùng họ tên và ngày sinh với dòng {$other['row']}.";
            }
        }

        $bedId = null;
        if ($c['bed'] !== null) {
            $bedCode = mb_strtoupper((string) $c['bed']);
            $bed = Db::one("SELECT b.id, b.code, b.status, b.room_id AS roomId, rm.status AS roomStatus,
                                   (SELECT ba.resident_id FROM bed_assignments ba WHERE ba.current_bed = b.id) AS occupant
                              FROM beds b JOIN rooms rm ON rm.id = b.room_id WHERE b.code = ? AND b.status <> 'removed'", [$bedCode]);
            if (!$bed) $errors[] = "Không có giường {$bedCode}.";
            elseif ($bed['status'] !== 'in_service' || $bed['roomStatus'] !== 'open') $errors[] = "Giường {$bedCode} đang ngừng sử dụng.";
            elseif ($bed['occupant']) $errors[] = "Giường {$bedCode} đã có người ở.";
            elseif (isset($ctx['beds'][$bedCode])) $errors[] = "Giường {$bedCode} đã xếp cho dòng {$ctx['beds'][$bedCode]['row']}.";
            else {
                $bedId = (int) $bed['id'];
                if ($valid) {
                    $others = Db::query("SELECT r.gender FROM bed_assignments ba JOIN beds b ON b.id = ba.current_bed JOIN residents r ON r.id = ba.resident_id WHERE b.room_id = ?", [$bed['roomId']]);
                    $genders = [...array_column($others, 'gender'), ...array_map(fn ($x) => $x['gender'], array_filter($ctx['beds'], fn ($x) => $x['roomId'] === (int) $bed['roomId']))];
                    if (array_filter($genders, fn ($g) => $g !== $valid['gender'])) $warnings[] = "Phòng của giường {$bedCode} có người khác giới.";
                }
            }
        }

        $values = ['code' => $code, 'fullName' => $c['fullName'], 'dateOfBirth' => $payload['dateOfBirth'], 'gender' => $c['gender'], 'bed' => $c['bed'] === null ? null : mb_strtoupper((string) $c['bed'])];
        $res = self::result($r, $values, $errors, $warnings, ['code' => $code, 'resident' => $valid, 'bedId' => $bedId]);
        if ($code !== null && !isset($ctx['codes'][$code])) {
            $ctx['codes'][$code] = ['row' => $r['row'], 'ok' => $res['status'] === 'ok', 'name' => $c['fullName'],
                'key' => $valid ? L::fold($valid['fullName']) . '|' . $valid['dateOfBirth'] : null, 'allergens' => [], 'conditions' => [], 'medicines' => []];
        }
        if ($bedId && $res['status'] === 'ok') {
            $ctx['beds'][mb_strtoupper((string) $c['bed'])] = ['row' => $r['row'], 'roomId' => (int) $bed['roomId'], 'gender' => $valid['gender']];
            $ctx['placements']++;
        }
        return $res;
    }

    /**
     * The resident a child row points to: a row of the file (by Mã tạm) or a resident
     * already in the app (by RS- code). Returns [values for the preview, data or null].
     */
    private static function resident(?string $ref, array &$ctx, array &$errors): array
    {
        if ($ref === null) { $errors[] = 'Thiếu Mã người cao tuổi.'; return [null, null]; }
        $code = mb_strtoupper($ref);
        if (isset($ctx['codes'][$code])) {
            if (!$ctx['codes'][$code]['ok']) $errors[] = "Dòng {$ctx['codes'][$code]['row']} ở trang Người cao tuổi ({$code}) đang có lỗi.";
            return [$ctx['codes'][$code]['name'], ['code' => $code]];
        }
        $found = Db::one('SELECT id, full_name AS fullName, status FROM residents WHERE resident_code = ?', [$code]);
        if (!$found) { $errors[] = "Không tìm thấy người cao tuổi có mã {$code} (trong tệp hoặc trong ứng dụng)."; return [null, null]; }
        if ($found['status'] === 'archived') { $errors[] = "Hồ sơ {$code} đã lưu trữ."; return [$found['fullName'], null]; }
        return [$found['fullName'], ['residentId' => (int) $found['id'], 'code' => $code]];
    }

    private static function checkAllergies(array $r, array &$ctx): array
    {
        $c = $r['cells'];
        $errors = [];
        $warnings = [];
        [$name, $who] = self::resident($c['resident'] === null ? null : (string) $c['resident'], $ctx, $errors);
        $payload = [
            'allergen' => $c['allergen'] === null ? null : (string) $c['allergen'],
            'type' => self::choice(L::ALLERGY_TYPE, $c['type'], 'Loại', $errors, true),
            'reaction' => $c['reaction'] === null ? null : (string) $c['reaction'],
            'severity' => self::choice(L::SEVERITY, $c['severity'], 'Mức độ', $errors) ?? 'moderate',
        ];
        if ($payload['allergen'] === null) $errors[] = 'Thiếu Chất gây dị ứng.';
        $valid = $errors ? null : self::validate(CareRules::allergy(), $payload, $errors);
        $skip = false;
        if ($valid && $who) {
            $key = L::fold($valid['allergen']);
            $exists = isset($who['residentId']) && Db::value('SELECT id FROM allergies WHERE resident_id = ? AND allergen = ?', [$who['residentId'], $valid['allergen']]);
            $seen = &self::seen($ctx, $who['code'], 'allergens');
            if ($exists || isset($seen[$key])) { $skip = true; $warnings[] = 'Dị ứng này đã có, sẽ bỏ qua.'; }
            $seen[$key] = true;
        }
        return self::result($r, ['resident' => $c['resident'], 'residentName' => $name, 'allergen' => $c['allergen'], 'type' => $c['type']],
            $errors, $warnings, ['payload' => $valid, ...($who ?? [])], $skip);
    }

    private static function checkConditions(array $r, array &$ctx): array
    {
        $c = $r['cells'];
        $errors = [];
        $warnings = [];
        [$name, $who] = self::resident($c['resident'] === null ? null : (string) $c['resident'], $ctx, $errors);
        $payload = [
            'name' => $c['name'] === null ? null : (string) $c['name'],
            'sinceDate' => self::partialDate($c['sinceDate'], $errors, $warnings),
            'notes' => $c['notes'] === null ? null : (string) $c['notes'],
        ];
        if ($payload['name'] === null) $errors[] = 'Thiếu Tên bệnh.';
        $valid = $errors ? null : self::validate(CareRules::condition(), array_filter($payload, fn ($v) => $v !== null), $errors);
        $skip = false;
        if ($valid && $who) {
            $key = L::fold($valid['name']);
            $exists = isset($who['residentId']) && Db::value('SELECT id FROM health_conditions WHERE resident_id = ? AND name = ?', [$who['residentId'], $valid['name']]);
            $seen = &self::seen($ctx, $who['code'], 'conditions');
            if ($exists || isset($seen[$key])) { $skip = true; $warnings[] = 'Bệnh lý này đã có, sẽ bỏ qua.'; }
            $seen[$key] = true;
        }
        return self::result($r, ['resident' => $c['resident'], 'residentName' => $name, 'name' => $c['name'], 'sinceDate' => $payload['sinceDate']],
            $errors, $warnings, ['payload' => $valid, ...($who ?? [])], $skip);
    }

    private static function checkMedications(array $r, array &$ctx): array
    {
        $c = $r['cells'];
        $errors = [];
        $warnings = [];
        [$name, $who] = self::resident($c['resident'] === null ? null : (string) $c['resident'], $ctx, $errors);
        $times = self::times($c['timesOfDay'], $errors);
        $payload = [
            'name' => $c['name'] === null ? null : (string) $c['name'],
            'dosage' => $c['dosage'] === null ? null : (string) $c['dosage'],
            'route' => self::choice(L::ROUTE, $c['route'], 'Đường dùng', $errors) ?? 'oral',
            'timesOfDay' => $times,
            'instructions' => $c['instructions'] === null ? null : (string) $c['instructions'],
            'startDate' => self::date($c['startDate'], 'Bắt đầu', $errors, true),
            'endDate' => self::date($c['endDate'], 'Kết thúc', $errors),
            'prescribedBy' => $c['prescribedBy'] === null ? null : (string) $c['prescribedBy'],
        ];
        if ($payload['name'] === null) $errors[] = 'Thiếu Tên thuốc.';
        if ($payload['dosage'] === null) $errors[] = 'Thiếu Liều lượng.';
        $valid = $errors ? null : self::validate(CareRules::medication(), array_filter($payload, fn ($v) => $v !== null), $errors);
        $skip = false;
        if ($valid && $who) {
            $key = L::fold($valid['name']) . '|' . L::fold($valid['dosage']);
            $exists = isset($who['residentId']) && Db::value('SELECT id FROM medications WHERE resident_id = ? AND name = ? AND dosage = ? AND active = 1', [$who['residentId'], $valid['name'], $valid['dosage']]);
            $seen = &self::seen($ctx, $who['code'], 'medicines');
            if ($exists || isset($seen[$key])) { $skip = true; $warnings[] = 'Thuốc này (cùng liều) đang dùng rồi, sẽ bỏ qua.'; }
            $seen[$key] = true;
            if ($valid['endDate'] ?? null) {
                if ($valid['endDate'] < Util::centerToday()) $warnings[] = 'Ngày kết thúc đã qua: thuốc sẽ không hiện trong danh sách thuốc hôm nay.';
            }
        }
        return self::result($r, ['resident' => $c['resident'], 'residentName' => $name, 'name' => $c['name'], 'dosage' => $c['dosage'],
            'timesOfDay' => $times ? implode(', ', $times) : $c['timesOfDay']], $errors, $warnings, ['payload' => $valid, ...($who ?? [])], $skip);
    }

    /** Per-resident memory of what the file already adds (to skip repeats). */
    private static function &seen(array &$ctx, string $code, string $what): array
    {
        $ctx['seen'][$code][$what] ??= [];
        return $ctx['seen'][$code][$what];
    }

    // ---------- Cell values ----------

    /** 'YYYY-MM-DD' from an Excel date, dd/mm/yyyy (also - or .), yyyy-mm-dd, or an Excel date number. */
    private static function date(mixed $v, string $label, array &$errors, bool $required = false): ?string
    {
        if ($v === null) { if ($required) $errors[] = "Thiếu {$label}."; return null; }
        if (is_int($v) || is_float($v)) {
            if ($v >= 1 && $v < 80000) return Xlsx::fromSerial((float) $v);
            $errors[] = "{$label} không phải là ngày."; return null;
        }
        $s = trim((string) $v);
        if (preg_match('/^(\d{4})-(\d{1,2})-(\d{1,2})/', $s, $m)) [$y, $mo, $d] = [(int) $m[1], (int) $m[2], (int) $m[3]];
        elseif (preg_match('/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/', $s, $m)) [$d, $mo, $y] = [(int) $m[1], (int) $m[2], (int) $m[3]];
        else { $errors[] = "{$label} \"{$s}\" không đúng dạng ngày/tháng/năm."; return null; }
        if (!checkdate($mo, $d, $y)) { $errors[] = "{$label} \"{$s}\" không phải ngày có thật."; return null; }
        return sprintf('%04d-%02d-%02d', $y, $mo, $d);
    }

    /** "Từ ngày" of a condition: a full date, or only the year (2010) or month (06/2015), kept as its first day. */
    private static function partialDate(mixed $v, array &$errors, array &$warnings): ?string
    {
        $s = is_string($v) ? trim($v) : $v;
        if (is_int($s) && $s >= 1900 && $s <= 2100) $s = (string) $s;
        if (is_string($s) && preg_match('/^(?:(\d{1,2})[\/.\-])?(\d{4})$/', $s, $m) && (int) ($m[1] ?: 1) >= 1 && (int) ($m[1] ?: 1) <= 12) {
            $date = sprintf('%04d-%02d-01', (int) $m[2], (int) ($m[1] ?: 1));
            $warnings[] = 'Từ ngày ghi là ' . substr($date, 8, 2) . '/' . substr($date, 5, 2) . '/' . substr($date, 0, 4) . '.';
            return $date;
        }
        return self::date($v, 'Từ ngày', $errors);
    }

    private static function choice(array $map, mixed $v, string $label, array &$errors, bool $required = false): ?string
    {
        if ($v === null) { if ($required) $errors[] = "Thiếu {$label}."; return null; }
        $value = L::value($map, $v);
        if ($value === null) $errors[] = "{$label} \"{$v}\" không hợp lệ: chọn " . implode(', ', $map) . '.';
        return $value;
    }

    /** "08:00, 20:00", "8h; 20h", "8:00 20:30" or an Excel time => ['08:00', '20:00']. */
    private static function times(mixed $v, array &$errors): ?array
    {
        if ($v === null) { $errors[] = 'Thiếu Giờ dùng.'; return null; }
        if (is_int($v) || is_float($v)) {
            if ($v >= 0 && $v < 1) { $mins = (int) round($v * 1440); return [sprintf('%02d:%02d', intdiv($mins, 60) % 24, $mins % 60)]; }
            if (is_int($v) && $v >= 0 && $v <= 23) return [sprintf('%02d:00', $v)];
            $errors[] = 'Giờ dùng không hợp lệ.'; return null;
        }
        $out = [];
        foreach (preg_split('/[,;\/\s]+/u', mb_strtolower((string) $v)) ?: [] as $part) {
            if ($part === '' || in_array($part, ['va', 'và', 'luc', 'lúc'], true)) continue;
            if (!preg_match('/^(\d{1,2})(?:[:hg.](\d{2})?)?$/u', $part, $m) || (int) $m[1] > 23 || (int) ($m[2] ?? 0) > 59) {
                $errors[] = "Giờ dùng \"{$v}\" không đúng dạng (ví dụ 08:00, 20:00)."; return null;
            }
            $out[] = sprintf('%02d:%02d', (int) $m[1], (int) ($m[2] ?? 0));
        }
        if (!$out) { $errors[] = 'Thiếu Giờ dùng.'; return null; }
        return $out;
    }

    /** Run the app's own rules (same as the forms); messages in Vietnamese where known. */
    private static function validate(\App\Schema $schema, array $payload, array &$errors): ?array
    {
        try {
            return V::parse($schema, $payload);
        } catch (ApiError $e) {
            foreach ($e->details ?? [] as $d) $errors[] = self::vi($d['field'], $d['message']);
            return null;
        }
    }

    private static function vi(string $field, string $message): string
    {
        $known = [
            'Full name must be at least 2 characters.' => 'Họ và tên quá ngắn.',
            'Full name must be at most 100 characters.' => 'Họ và tên quá dài (tối đa 100 ký tự).',
            'Age must be between 50 and 120.' => 'Tuổi phải từ 50 đến 120 (kiểm tra Ngày sinh).',
            'Admission date cannot be in the future.' => 'Ngày vào không được ở tương lai.',
            'Admission date must be after date of birth.' => 'Ngày vào phải sau ngày sinh.',
            'Allergen must be at least 2 characters.' => 'Chất gây dị ứng quá ngắn.',
            'Condition must be at least 2 characters.' => 'Tên bệnh quá ngắn.',
            'Date cannot be in the future.' => 'Từ ngày không được ở tương lai.',
            'Name must be at least 2 characters.' => 'Tên thuốc quá ngắn.',
            'Dosage is required.' => 'Thiếu Liều lượng.',
            'Times must be HH:MM.' => 'Giờ dùng phải có dạng 08:00.',
            'Add at least one time.' => 'Thiếu Giờ dùng.',
            'End date cannot be before start date.' => 'Ngày kết thúc trước ngày bắt đầu.',
        ];
        if (isset($known[$message])) return $known[$message];
        if (preg_match('/at most (\d+)/', $message, $m)) return "Ô {$field} quá dài (tối đa {$m[1]} ký tự).";
        return "{$field}: {$message}";
    }

    // ---------- Keeping the checked rows between preview and confirm ----------

    private static function dir(): string
    {
        $dir = Config::get('var_dir') . '/import';
        if (!is_dir($dir)) @mkdir($dir, 0750, true);
        foreach (glob($dir . '/*.json') ?: [] as $f) if (filemtime($f) < time() - 2 * self::TTL) @unlink($f);
        return $dir;
    }

    private static function store(string $token, array $data): void
    {
        $path = self::dir() . "/{$token}.json";
        file_put_contents($path, json_encode($data, JSON_UNESCAPED_UNICODE), LOCK_EX);
        @chmod($path, 0600);
    }

    private static function load(string $token): ?array
    {
        if (!preg_match('/^[a-f0-9]{32}$/', $token)) return null;
        $path = self::dir() . "/{$token}.json";
        return is_file($path) ? json_decode((string) file_get_contents($path), true) : null;
    }

    private static function forget(string $token): void
    {
        @unlink(self::dir() . "/{$token}.json");
    }
}
