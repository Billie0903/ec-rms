<?php
declare(strict_types=1);

namespace App;

/**
 * Who may do what. TABLE holds the defaults; Admins can switch most of them per role on the
 * "Phân quyền" board, stored in role_permissions (migration 012) as differences from TABLE.
 * The signed-in user's permissions are sent with /auth/me so the client shows the right buttons.
 *
 *   admin       full control; the first Admin is the locked Owner (users.is_owner)
 *   office      admissions, profiles, relatives; no medical records
 *   head_nurse  runs daily care, assigns nurses, edits medicines and allergies
 *   pharmacist  edits medicines and allergies, records care like a nurse
 *   nurse       records vitals, notes, schedule, photos and doses
 *   relative    family portal only
 */
final class Permissions
{
    public const ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse', 'relative'];
    public const STAFF_ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse'];
    public const CLINICAL_ROLES = ['admin', 'head_nurse', 'pharmacist', 'nurse'];
    /** Who can be a resident's primary nurse: nurses and the head nurse. */
    public const NURSE_ROLES = ['head_nurse', 'nurse'];
    private const MEDICINE_EDITORS = ['admin', 'head_nurse', 'pharmacist'];

    public const TABLE = [
        'residents.read' => self::STAFF_ROLES,
        'residents.write' => ['admin', 'office', 'head_nurse'],
        'residents.archive' => ['admin'],
        'archive.request' => ['office', 'head_nurse', 'pharmacist', 'nurse'],
        'allergies.read' => self::STAFF_ROLES,
        'allergies.write' => self::MEDICINE_EDITORS,
        'conditions.read' => self::CLINICAL_ROLES,
        'conditions.write' => self::MEDICINE_EDITORS,
        'medications.read' => self::CLINICAL_ROLES,
        'medications.write' => self::MEDICINE_EDITORS,
        'doses.read' => self::CLINICAL_ROLES,
        'doses.record' => self::CLINICAL_ROLES,
        'care.read' => self::CLINICAL_ROLES,
        'care.write' => self::CLINICAL_ROLES,
        'care.delete' => ['admin'],
        'photos.read' => self::CLINICAL_ROLES,
        'photos.write' => self::CLINICAL_ROLES,
        'summaries.read' => self::CLINICAL_ROLES,
        'summaries.write' => self::CLINICAL_ROLES,
        'rooms.read' => self::STAFF_ROLES,
        'rooms.manage' => ['admin'],
        'placement.write' => ['admin', 'office', 'head_nurse'],
        'assignments.manage' => ['admin', 'head_nurse'],
        'relatives.read' => self::STAFF_ROLES,
        'relatives.write' => ['admin', 'office'],
        'calls.read' => self::STAFF_ROLES,
        'calls.log' => self::STAFF_ROLES,
        'family.notify' => ['admin', 'office', 'head_nurse'],
        'users.manage' => ['admin'],
        // Office creates and looks after staff and family accounts, but never Admin accounts.
        'users.manage_staff' => ['admin', 'office'],
        'audit.read' => ['admin'],
        'permissions.manage' => ['admin'],
        // Work log ("Nhật ký công việc"): everyone's, or only your own.
        'carelog.read_all' => ['admin', 'head_nurse', 'pharmacist'],
        'carelog.read_own' => self::CLINICAL_ROLES,
        // Spreadsheets: export holds health data, import creates residents and medicines.
        'data.export' => ['admin', 'head_nurse'],
        'data.import' => ['admin', 'head_nurse'],
        // Medicine and supplies stock: everyone records what comes in (Office at the front desk too),
        // nurses also give out and open; pharmacist and head nurse run the catalogue, counts and disposal.
        'stock.read' => self::STAFF_ROLES,
        'stock.receive' => self::STAFF_ROLES,
        'stock.issue' => self::CLINICAL_ROLES,
        'stock.manage' => ['admin', 'head_nurse', 'pharmacist'],
        'family.read' => ['relative'],
    ];

    /**
     * The board: groups of switches with Vietnamese labels. Every permission in TABLE appears once.
     * 'needs' = permissions it cannot work without (switched on with it; switching one of those off
     * switches it off too). 'medical' = health data; the board warns before giving it to Office.
     */
    public const CATALOG = [
        ['key' => 'residents', 'label' => 'Hồ sơ người cao tuổi', 'items' => [
            ['key' => 'residents.read', 'label' => 'Xem danh sách và hồ sơ'],
            ['key' => 'residents.write', 'label' => 'Thêm và sửa hồ sơ', 'needs' => ['residents.read']],
            ['key' => 'archive.request', 'label' => 'Gửi yêu cầu lưu trữ hồ sơ', 'needs' => ['residents.read']],
            ['key' => 'residents.archive', 'label' => 'Duyệt lưu trữ / khôi phục hồ sơ', 'needs' => ['residents.read']],
        ]],
        ['key' => 'medical', 'label' => 'Y tế', 'items' => [
            ['key' => 'allergies.read', 'label' => 'Xem dị ứng', 'needs' => ['residents.read']],
            ['key' => 'allergies.write', 'label' => 'Sửa dị ứng', 'needs' => ['allergies.read'], 'medical' => true],
            ['key' => 'conditions.read', 'label' => 'Xem bệnh lý', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'conditions.write', 'label' => 'Sửa bệnh lý', 'needs' => ['conditions.read'], 'medical' => true],
            ['key' => 'medications.read', 'label' => 'Xem thuốc', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'medications.write', 'label' => 'Kê và sửa thuốc', 'needs' => ['medications.read'], 'medical' => true],
            ['key' => 'doses.read', 'label' => 'Xem thuốc hôm nay', 'needs' => ['medications.read'], 'medical' => true],
            ['key' => 'doses.record', 'label' => 'Ghi đã cho uống thuốc', 'needs' => ['doses.read'], 'medical' => true],
        ]],
        ['key' => 'care', 'label' => 'Chăm sóc hằng ngày', 'items' => [
            ['key' => 'care.read', 'label' => 'Xem chỉ số, ghi chú, lịch', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'care.write', 'label' => 'Ghi chỉ số, ghi chú, lịch', 'needs' => ['care.read'], 'medical' => true],
            ['key' => 'care.delete', 'label' => 'Xóa ghi chép của người khác', 'needs' => ['care.read'], 'medical' => true],
            ['key' => 'photos.read', 'label' => 'Xem ảnh gửi gia đình', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'photos.write', 'label' => 'Đăng ảnh gửi gia đình', 'needs' => ['photos.read'], 'medical' => true],
            ['key' => 'summaries.read', 'label' => 'Xem tóm tắt tuần', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'summaries.write', 'label' => 'Viết tóm tắt tuần', 'needs' => ['summaries.read'], 'medical' => true],
        ]],
        ['key' => 'rooms', 'label' => 'Phòng và phân công', 'items' => [
            ['key' => 'rooms.read', 'label' => 'Xem phòng và giường'],
            ['key' => 'rooms.manage', 'label' => 'Thêm và sửa phòng, giường, cài đặt', 'needs' => ['rooms.read']],
            ['key' => 'placement.write', 'label' => 'Xếp và chuyển giường', 'needs' => ['rooms.read', 'residents.read']],
            ['key' => 'assignments.manage', 'label' => 'Phân công điều dưỡng', 'needs' => ['residents.read']],
        ]],
        ['key' => 'family', 'label' => 'Gia đình', 'items' => [
            ['key' => 'relatives.read', 'label' => 'Xem người thân được liên kết', 'needs' => ['residents.read']],
            ['key' => 'relatives.write', 'label' => 'Liên kết người thân, tạo tài khoản gia đình, gửi link đặt lại mật khẩu cho người thân', 'needs' => ['relatives.read']],
            ['key' => 'calls.read', 'label' => 'Xem nhật ký gọi gia đình', 'needs' => ['residents.read']],
            ['key' => 'calls.log', 'label' => 'Ghi cuộc gọi gia đình', 'needs' => ['calls.read']],
            ['key' => 'family.notify', 'label' => 'Gửi thông báo cho gia đình', 'needs' => ['relatives.read']],
        ]],
        ['key' => 'accounts', 'label' => 'Tài khoản và phân quyền', 'items' => [
            ['key' => 'users.manage_staff', 'label' => 'Tạo, sửa, khóa tài khoản và gửi link đặt lại mật khẩu (trừ Quản trị viên)'],
            ['key' => 'users.manage', 'label' => 'Quản lý mọi tài khoản, kể cả Quản trị viên'],
            ['key' => 'permissions.manage', 'label' => 'Mở bảng phân quyền này'],
        ]],
        ['key' => 'logs', 'label' => 'Nhật ký', 'items' => [
            ['key' => 'carelog.read_own', 'label' => 'Xem nhật ký công việc của mình', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'carelog.read_all', 'label' => 'Xem nhật ký công việc của mọi người', 'needs' => ['carelog.read_own'], 'medical' => true],
            ['key' => 'audit.read', 'label' => 'Xem nhật ký hoạt động (lịch sử thay đổi)'],
        ]],
        ['key' => 'stock', 'label' => 'Kho thuốc & vật tư', 'items' => [
            ['key' => 'stock.read', 'label' => 'Xem tồn kho, hạn dùng, danh sách cần bổ sung', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'stock.receive', 'label' => 'Ghi nhận thuốc / vật tư nhận vào (có giá, ghi chú)', 'needs' => ['stock.read']],
            ['key' => 'stock.issue', 'label' => 'Xuất vật tư, ghi mở chai / tuýp', 'needs' => ['stock.read']],
            ['key' => 'stock.manage', 'label' => 'Danh mục, kiểm kê, hủy, trả gia đình, ghép thuốc, đóng yêu cầu', 'needs' => ['stock.receive', 'stock.issue']],
        ]],
        ['key' => 'data', 'label' => 'Excel', 'items' => [
            ['key' => 'data.export', 'label' => 'Xuất Excel (có dữ liệu sức khỏe)', 'needs' => ['residents.read'], 'medical' => true],
            ['key' => 'data.import', 'label' => 'Nhập Excel (tạo hồ sơ, dị ứng, thuốc)', 'needs' => ['data.export', 'residents.write']],
        ]],
        ['key' => 'portal', 'label' => 'Cổng gia đình', 'items' => [
            ['key' => 'family.read', 'label' => 'Trang “Người thân của tôi”'],
        ]],
    ];

    /** Roles whose switches can change. Admins always keep the defaults (everything), relatives only see the family portal. */
    public const EDITABLE_ROLES = ['office', 'head_nurse', 'pharmacist', 'nurse'];
    /** Never switchable: account control above Office level, the board itself, the family portal, and the
     *  resident list every staff page starts from. */
    public const LOCKED_PERMISSIONS = ['users.manage', 'permissions.manage', 'family.read', 'residents.read'];

    /** @var array<string, array<string, bool>>|null role => permission => allowed (differences from TABLE) */
    private static ?array $overrides = null;

    public static function can(string $role, string $permission): bool
    {
        if (!isset(self::TABLE[$permission])) throw new \LogicException("Unknown permission: $permission");
        $o = self::overrides()[$role][$permission] ?? null;
        return $o ?? in_array($role, self::TABLE[$permission], true);
    }

    public static function isDefault(string $role, string $permission): bool
    {
        return in_array($role, self::TABLE[$permission], true);
    }

    public static function editable(string $role, string $permission): bool
    {
        return in_array($role, self::EDITABLE_ROLES, true) && !in_array($permission, self::LOCKED_PERMISSIONS, true) && isset(self::TABLE[$permission]);
    }

    /** Every permission the role holds, for /auth/me. */
    public static function forRole(string $role): array
    {
        return array_values(array_filter(array_keys(self::TABLE), fn ($p) => self::can($role, $p)));
    }

    /** role => [permission => bool] for every role. */
    public static function matrix(): array
    {
        $m = [];
        foreach (self::ROLES as $role) foreach (array_keys(self::TABLE) as $p) $m[$role][$p] = self::can($role, $p);
        return $m;
    }

    /** permission => what it needs. */
    public static function needs(): array
    {
        $n = [];
        foreach (self::CATALOG as $g) foreach ($g['items'] as $i) $n[$i['key']] = $i['needs'] ?? [];
        return $n;
    }

    /**
     * One switch flipped: returns the role's full set after it, with what it needs switched on
     * (when turning on) or what depends on it switched off (when turning off).
     */
    public static function applySwitch(array $current, string $permission, bool $allowed): array
    {
        $needs = self::needs();
        $set = $current;
        if ($allowed) {
            $todo = [$permission];
            while ($todo) {
                $p = array_pop($todo);
                if (!empty($set[$p])) continue;
                $set[$p] = true;
                foreach ($needs[$p] ?? [] as $n) $todo[] = $n;
            }
        } else {
            $todo = [$permission];
            while ($todo) {
                $p = array_pop($todo);
                if (array_key_exists($p, $set) && !$set[$p]) continue;
                $set[$p] = false;
                foreach ($needs as $k => $list) if (in_array($p, $list, true)) $todo[] = $k;
            }
        }
        return $set;
    }

    /** Overrides from the database, read once per request. Without the table (migration 012 not run yet) the defaults apply. */
    private static function overrides(): array
    {
        if (self::$overrides !== null) return self::$overrides;
        try {
            $rows = Db::query('SELECT role, permission, allowed FROM role_permissions');
        } catch (\Throwable) {
            $rows = [];
        }
        $o = [];
        foreach ($rows as $r) {
            // Rows for a locked switch or a removed permission are ignored.
            if (self::editable($r['role'], $r['permission'])) $o[$r['role']][$r['permission']] = (bool) $r['allowed'];
        }
        return self::$overrides = $o;
    }

    /** Tests set the overrides directly; null reloads them from the database next time. */
    public static function setOverrides(?array $o): void
    {
        self::$overrides = $o;
    }
}
