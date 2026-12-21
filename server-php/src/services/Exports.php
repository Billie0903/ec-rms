<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Labels as L;
use App\Util;
use App\Xlsx;

/**
 * Excel exports (Admin and head nurse). These files hold health data: each export is
 * written to the audit log, and the page reminds staff to keep the files safe.
 */
final class Exports
{
    public const KINDS = ['residents', 'medications', 'doses', 'vitals', 'beds'];
    /** Kinds that need a date range, and the longest range allowed. */
    private const RANGED = ['doses' => 92, 'vitals' => 366];

    /** @return array{0: string, 1: string} [file name, .xlsx bytes] */
    public static function export(string $kind, array $q, array $actor, string $ip): array
    {
        $today = Util::centerToday();
        $from = $to = null;
        if (isset(self::RANGED[$kind])) {
            $to = $q['to'] ?? $today;
            $from = $q['from'] ?? substr($to, 0, 8) . '01';
            if ($from > $to) [$from, $to] = [$to, $from];
            $days = (int) (new \DateTimeImmutable($from))->diff(new \DateTimeImmutable($to))->days + 1;
            if ($days > self::RANGED[$kind]) {
                throw ApiError::badRequest('The date range is too long.', [['field' => 'from', 'message' => 'At most ' . self::RANGED[$kind] . ' days.']]);
            }
        }
        $sheet = match ($kind) {
            'residents' => self::residents(),
            'medications' => self::medications(),
            'doses' => self::doses($from, $to, $today),
            'vitals' => self::vitals($from, $to),
            'beds' => self::beds(),
        };
        Audit::record((int) $actor['id'], 'data.export', 'export', null, after: ['kind' => $kind, 'from' => $from, 'to' => $to, 'rows' => count($sheet['rows'])], ip: $ip);
        $range = $from ? ($from === $to ? "-{$from}" : "-{$from}-den-{$to}") : "-{$today}";
        $names = ['residents' => 'nguoi-cao-tuoi', 'medications' => 'thuoc', 'doses' => 'lieu-thuoc', 'vitals' => 'chi-so', 'beds' => 'phong-giuong'];
        return ["sao-mai-{$names[$kind]}{$range}.xlsx", Xlsx::build([$sheet])];
    }

    /** Stock exports (anyone who can see the stock): current stock by batch, movements, center stock used for residents. */
    public static function stock(string $kind, array $q, array $actor, string $ip): array
    {
        $today = Util::centerToday();
        $to = $q['to'] ?? $today;
        $from = $q['from'] ?? substr($to, 0, 8) . '01';
        if ($from > $to) [$from, $to] = [$to, $from];
        $source = ['family' => 'Gia đình mang', 'center' => 'Trung tâm mua', 'prescription' => 'Theo đơn bác sĩ', 'other' => 'Khác'];
        $kindLabel = ['receive' => 'Nhận', 'dose' => 'Cho uống', 'dose_undo' => 'Hoàn liều', 'issue' => 'Xuất dùng', 'count' => 'Kiểm kê', 'discard' => 'Hủy bỏ', 'return' => 'Trả gia đình', 'open' => 'Mở'];
        $items = [];
        foreach (Stock::items(true) as $it) $items[$it['id']] = $it;
        if ($kind === 'stock') {
            $from = $to = null;
            $rows = Db::query("SELECT b.*, r.full_name AS residentName, r.resident_code AS residentCode FROM stock_batches b LEFT JOIN residents r ON r.id = b.resident_id
                                WHERE b.finished_at IS NULL ORDER BY b.resident_id IS NOT NULL, r.full_name, b.item_id, b.expiry_date");
            $sheet = ['name' => 'Tồn kho', 'columns' => [
                ['header' => 'Nhóm', 'width' => 16], ['header' => 'Mặt hàng', 'width' => 28], ['header' => 'Của', 'width' => 22], ['header' => 'Mã hồ sơ', 'width' => 10],
                ['header' => 'Nguồn', 'width' => 16], ['header' => 'Còn lại', 'type' => 'number', 'width' => 9], ['header' => 'Đơn vị', 'width' => 8],
                ['header' => 'Đã nhận', 'type' => 'number', 'width' => 9], ['header' => 'Đơn giá (đ)', 'type' => 'number', 'width' => 12], ['header' => 'Giá trị còn lại (đ)', 'type' => 'number', 'width' => 16],
                ['header' => 'Ngày nhận', 'type' => 'date', 'width' => 12], ['header' => 'Hạn dùng', 'type' => 'date', 'width' => 12], ['header' => 'Ngày mở', 'type' => 'date', 'width' => 12],
                ['header' => 'Số lô', 'width' => 12], ['header' => 'Người mang đến', 'width' => 18], ['header' => 'Ghi chú', 'width' => 30, 'type' => 'wrap']],
                'rows' => array_map(fn ($b) => [
                    $items[$b['item_id']]['categoryName'] ?? '', $items[$b['item_id']]['label'] ?? '', $b['residentName'] ?? 'Trung tâm', $b['residentCode'],
                    $source[$b['source']] ?? $b['source'], (float) $b['quantity_left'], $items[$b['item_id']]['unit'] ?? '', (float) $b['quantity_received'],
                    $b['unit_price'] === null ? null : (float) $b['unit_price'], $b['unit_price'] === null ? null : (float) $b['unit_price'] * (float) $b['quantity_left'],
                    substr((string) $b['received_at'], 0, 10), $b['expiry_date'], $b['opened_at'], $b['lot_number'], $b['brought_by'], $b['note'],
                ], $rows)];
        } elseif ($kind === 'movements') {
            $days = (int) (new \DateTimeImmutable($from))->diff(new \DateTimeImmutable($to))->days + 1;
            if ($days > 366) throw ApiError::badRequest('The date range is too long.', [['field' => 'from', 'message' => 'At most 366 days.']]);
            $rows = Db::query("SELECT m.*, r.full_name AS residentName, u.full_name AS byName, b.unit_price, b.lot_number
                                 FROM stock_movements m LEFT JOIN residents r ON r.id = m.resident_id LEFT JOIN users u ON u.id = m.created_by
                                 LEFT JOIN stock_batches b ON b.id = m.batch_id
                                WHERE m.created_at >= ? AND m.created_at < ? + INTERVAL 1 DAY ORDER BY m.created_at, m.id", [$from, $to]);
            $sheet = ['name' => 'Lịch sử kho', 'columns' => [
                ['header' => 'Thời gian', 'type' => 'datetime', 'width' => 17], ['header' => 'Loại', 'width' => 12], ['header' => 'Mặt hàng', 'width' => 28],
                ['header' => 'Cho', 'width' => 22], ['header' => 'Số lượng', 'type' => 'number', 'width' => 10], ['header' => 'Đơn vị', 'width' => 8],
                ['header' => 'Lấy từ kho trung tâm', 'width' => 12], ['header' => 'Giá trị (đ)', 'type' => 'number', 'width' => 12], ['header' => 'Số lô', 'width' => 12],
                ['header' => 'Người thực hiện', 'width' => 20], ['header' => 'Ghi chú', 'width' => 30, 'type' => 'wrap']],
                'rows' => array_map(fn ($m) => [
                    $m['created_at'], $kindLabel[$m['kind']] ?? $m['kind'], $items[$m['item_id']]['label'] ?? '', $m['residentName'] ?? 'Trung tâm',
                    (float) $m['quantity'], $items[$m['item_id']]['unit'] ?? '', $m['from_center'] ? 'Có' : '',
                    $m['unit_price'] === null ? null : (float) $m['unit_price'] * (float) $m['quantity'], $m['lot_number'], $m['byName'],
                    trim(($m['reason'] === 'no_stock' ? 'Không có trong kho. ' : '') . ($m['note'] ?? '')),
                ], $rows)];
        } else {
            $rows = Stock::covered($from, $to);
            $sheet = ['name' => 'Trung tâm cấp', 'columns' => [
                ['header' => 'Mã hồ sơ', 'width' => 10], ['header' => 'Người cao tuổi', 'width' => 24], ['header' => 'Mặt hàng', 'width' => 28],
                ['header' => 'Số lượng', 'type' => 'number', 'width' => 10], ['header' => 'Giá trị (đ)', 'type' => 'number', 'width' => 14],
                ['header' => 'Từ', 'type' => 'datetime', 'width' => 17], ['header' => 'Đến', 'type' => 'datetime', 'width' => 17], ['header' => 'Ghi chú', 'width' => 26]],
                'rows' => array_map(fn ($r) => [$r['residentCode'], $r['residentName'], $r['item'], $r['quantity'], $r['value'], $r['firstAt'], $r['lastAt'],
                    $r['unpriced'] ? 'Có lô chưa nhập giá' : ''], $rows)];
        }
        Audit::record((int) $actor['id'], 'data.export', 'export', null, after: ['kind' => "stock-{$kind}", 'from' => $from, 'to' => $to, 'rows' => count($sheet['rows'])], ip: $ip);
        $names = ['stock' => 'ton-kho', 'movements' => 'lich-su-kho', 'covered' => 'trung-tam-cap'];
        $range = $from ? "-{$from}-den-{$to}" : "-{$today}";
        return ["sao-mai-{$names[$kind]}{$range}.xlsx", Xlsx::build([$sheet])];
    }

    private static function residents(): array
    {
        $rows = Db::query(
            "SELECT r.id, r.resident_code AS code, r.full_name AS fullName, r.date_of_birth AS dob,
                    TIMESTAMPDIFF(YEAR, r.date_of_birth, CURDATE()) AS age, r.gender, r.status, r.admission_date AS admitted,
                    b.code AS bed, n.full_name AS nurse, r.mobility_level AS mobility, r.fall_risk AS fallRisk,
                    r.diet_notes AS diet, r.cognitive_status AS cognitive, r.primary_doctor AS doctor, r.preferred_hospital AS hospital
               FROM residents r
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id LEFT JOIN beds b ON b.id = ba.bed_id
               LEFT JOIN users n ON n.id = r.primary_nurse_id
              ORDER BY FIELD(r.status, 'active', 'hospital', 'discharged', 'deceased', 'archived'), b.code IS NULL, b.code, r.full_name");
        $allergies = [];
        foreach (Db::query('SELECT resident_id AS rid, allergen, type, severity FROM allergies ORDER BY allergen') as $a) {
            $allergies[$a['rid']][] = "{$a['allergen']} (" . L::of(L::ALLERGY_TYPE, $a['type']) . ', ' . mb_strtolower((string) L::of(L::SEVERITY, $a['severity'])) . ')';
        }
        $conditions = self::byResident('SELECT resident_id AS rid, name AS v FROM health_conditions ORDER BY name');
        return [
            'name' => 'Người cao tuổi',
            'columns' => [
                ['header' => 'Mã hồ sơ', 'width' => 10], ['header' => 'Họ và tên', 'width' => 24], ['header' => 'Ngày sinh', 'type' => 'date', 'width' => 12],
                ['header' => 'Tuổi', 'type' => 'number', 'width' => 6], ['header' => 'Giới tính', 'width' => 9], ['header' => 'Trạng thái', 'width' => 14],
                ['header' => 'Ngày vào', 'type' => 'date', 'width' => 12], ['header' => 'Giường', 'width' => 10], ['header' => 'Điều dưỡng phụ trách', 'width' => 20],
                ['header' => 'Đi lại', 'width' => 16], ['header' => 'Nguy cơ té ngã', 'width' => 12], ['header' => 'Dị ứng', 'width' => 30, 'type' => 'wrap'],
                ['header' => 'Bệnh lý', 'width' => 30, 'type' => 'wrap'], ['header' => 'Chế độ ăn', 'width' => 24, 'type' => 'wrap'],
                ['header' => 'Nhận thức', 'width' => 20, 'type' => 'wrap'], ['header' => 'Bác sĩ chính', 'width' => 18], ['header' => 'Bệnh viện ưu tiên', 'width' => 20],
            ],
            'rows' => array_map(fn ($r) => [
                $r['code'], $r['fullName'], $r['dob'], (int) $r['age'], L::of(L::GENDER, $r['gender']), L::of(L::STATUS, $r['status']), $r['admitted'],
                $r['bed'], $r['nurse'], L::of(L::MOBILITY, $r['mobility']), L::of(L::FALL_RISK, $r['fallRisk']),
                implode("\n", $allergies[$r['id']] ?? []), implode("\n", $conditions[$r['id']] ?? []), $r['diet'], $r['cognitive'], $r['doctor'], $r['hospital'],
            ], $rows),
        ];
    }

    private static function byResident(string $sql): array
    {
        $out = [];
        foreach (Db::query($sql) as $r) $out[$r['rid']][] = $r['v'];
        return $out;
    }

    /** Medicines in use (stopped ones are left out). */
    private static function medications(): array
    {
        $rows = Db::query(
            "SELECT r.resident_code AS code, r.full_name AS resident, b.code AS bed, m.name, m.dosage, m.route, m.times_of_day AS times,
                    m.instructions, m.start_date AS startDate, m.end_date AS endDate, m.prescribed_by AS prescribedBy
               FROM medications m JOIN residents r ON r.id = m.resident_id
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id LEFT JOIN beds b ON b.id = ba.bed_id
              WHERE m.active = 1 AND r.status IN ('active', 'hospital')
              ORDER BY b.code IS NULL, b.code, r.full_name, m.name");
        return [
            'name' => 'Thuốc đang dùng',
            'columns' => [
                ['header' => 'Mã hồ sơ', 'width' => 10], ['header' => 'Người cao tuổi', 'width' => 24], ['header' => 'Giường', 'width' => 10],
                ['header' => 'Tên thuốc', 'width' => 24], ['header' => 'Liều lượng', 'width' => 14], ['header' => 'Đường dùng', 'width' => 12],
                ['header' => 'Giờ dùng', 'width' => 16], ['header' => 'Hướng dẫn', 'width' => 28, 'type' => 'wrap'],
                ['header' => 'Bắt đầu', 'type' => 'date', 'width' => 12], ['header' => 'Kết thúc', 'type' => 'date', 'width' => 12], ['header' => 'Người kê đơn', 'width' => 18],
            ],
            'rows' => array_map(fn ($m) => [
                $m['code'], $m['resident'], $m['bed'], $m['name'], $m['dosage'], L::of(L::ROUTE, $m['route']),
                implode(', ', json_decode((string) $m['times'], true) ?: []), $m['instructions'], $m['startDate'], $m['endDate'], $m['prescribedBy'],
            ], $rows),
        ];
    }

    /** Every dose due in the range, recorded or not (today: only those whose time has passed count as "not recorded"). */
    private static function doses(string $from, string $to, string $today): array
    {
        $now = (new \DateTimeImmutable('now', new \DateTimeZone(\App\Config::get('center_tz'))))->format('H:i');
        $rows = [];
        for ($day = $from; $day <= $to && $day <= $today; $day = (new \DateTimeImmutable($day))->modify('+1 day')->format('Y-m-d')) {
            foreach (Doses::checklist($day)['doses'] as $d) {
                $rec = $d['record'];
                if (!$rec && $day === $today && $d['time'] > $now) continue;
                $rows[] = [$day, $d['time'], $d['residentName'], $d['bedCode'], $d['name'], $d['dosage'],
                    $rec ? L::of(L::DOSE_STATUS, $rec['status']) : 'Chưa ghi', $rec['note'] ?? null, $rec['recordedByName'] ?? null, $rec['recordedAt'] ?? null];
            }
        }
        return [
            'name' => 'Liều thuốc',
            'columns' => [
                ['header' => 'Ngày', 'type' => 'date', 'width' => 12], ['header' => 'Giờ', 'width' => 7], ['header' => 'Người cao tuổi', 'width' => 24],
                ['header' => 'Giường', 'width' => 10], ['header' => 'Thuốc', 'width' => 22], ['header' => 'Liều lượng', 'width' => 14],
                ['header' => 'Kết quả', 'width' => 13], ['header' => 'Ghi chú', 'width' => 30, 'type' => 'wrap'], ['header' => 'Người ghi', 'width' => 20],
                ['header' => 'Lúc ghi', 'type' => 'datetime', 'width' => 17],
            ],
            'rows' => $rows,
        ];
    }

    private static function vitals(string $from, string $to): array
    {
        $rows = Db::query(
            "SELECT v.measured_at AS at, r.resident_code AS code, r.full_name AS resident, b.code AS bed, v.bp_systolic AS sys, v.bp_diastolic AS dia,
                    v.pulse, v.temperature_c AS temp, v.spo2, v.weight_kg AS weight, v.blood_sugar_mmol AS sugar, u.full_name AS who
               FROM vital_signs v JOIN residents r ON r.id = v.resident_id
               LEFT JOIN bed_assignments ba ON ba.current_resident = r.id LEFT JOIN beds b ON b.id = ba.bed_id
               LEFT JOIN users u ON u.id = v.recorded_by
              WHERE v.measured_at >= ? AND v.measured_at < ? + INTERVAL 1 DAY
              ORDER BY v.measured_at, r.full_name", [$from, $to]);
        $num = fn ($v) => $v === null ? null : Util::num($v);
        return [
            'name' => 'Chỉ số sức khỏe',
            'columns' => [
                ['header' => 'Thời điểm đo', 'type' => 'datetime', 'width' => 17], ['header' => 'Mã hồ sơ', 'width' => 10], ['header' => 'Người cao tuổi', 'width' => 24],
                ['header' => 'Giường', 'width' => 10], ['header' => 'HA tâm thu', 'type' => 'number', 'width' => 10], ['header' => 'HA tâm trương', 'type' => 'number', 'width' => 12],
                ['header' => 'Mạch', 'type' => 'number', 'width' => 7], ['header' => 'Nhiệt độ (°C)', 'type' => 'number', 'width' => 11], ['header' => 'SpO2 (%)', 'type' => 'number', 'width' => 9],
                ['header' => 'Cân nặng (kg)', 'type' => 'number', 'width' => 11], ['header' => 'Đường huyết (mmol/L)', 'type' => 'number', 'width' => 12], ['header' => 'Người đo', 'width' => 20],
            ],
            'rows' => array_map(fn ($v) => [$v['at'], $v['code'], $v['resident'], $v['bed'], $num($v['sys']), $num($v['dia']), $num($v['pulse']),
                $num($v['temp']), $num($v['spo2']), $num($v['weight']), $num($v['sugar']), $v['who']], $rows),
        ];
    }

    private static function beds(): array
    {
        $rows = Db::query(
            "SELECT rm.zone, rm.floor, rm.code AS room, rm.room_type AS type, rm.status AS roomStatus, b.code AS bed, b.status,
                    r.full_name AS resident, r.gender, ba.start_at AS since
               FROM beds b JOIN rooms rm ON rm.id = b.room_id
               LEFT JOIN bed_assignments ba ON ba.current_bed = b.id LEFT JOIN residents r ON r.id = ba.resident_id
              WHERE b.status <> 'removed'
              ORDER BY rm.zone IS NULL, rm.zone, rm.floor, rm.code, b.position");
        return [
            'name' => 'Phòng và giường',
            'columns' => [
                ['header' => 'Khu', 'width' => 6], ['header' => 'Tầng', 'type' => 'number', 'width' => 6], ['header' => 'Phòng', 'width' => 9],
                ['header' => 'Loại phòng', 'width' => 18], ['header' => 'Giường', 'width' => 10], ['header' => 'Tình trạng', 'width' => 15],
                ['header' => 'Người đang ở', 'width' => 24], ['header' => 'Giới tính', 'width' => 9], ['header' => 'Từ ngày', 'type' => 'date', 'width' => 12],
            ],
            'rows' => array_map(fn ($b) => [
                $b['zone'], $b['floor'] === null ? null : (int) $b['floor'], $b['room'], L::of(L::ROOM_TYPE, $b['type']), $b['bed'],
                $b['status'] === 'out_of_service' || $b['roomStatus'] !== 'open' ? 'Ngừng sử dụng' : ($b['resident'] ? 'Có người' : 'Trống'),
                $b['resident'], L::of(L::GENDER, $b['gender']), $b['since'] ? substr((string) $b['since'], 0, 10) : null,
            ], $rows),
        ];
    }
}
