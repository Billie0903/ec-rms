<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;
use App\Util;

final class UserModel
{
    private static function cols(): string
    {
        return 'id, full_name, email, phone, role, (COALESCE(is_owner, 0) = 1) AS is_owner, status, last_login_at, created_at, updated_at, '
            . Util::userPhotoUrlSql('users') . ' AS photo_url';
    }

    public static function findById(int $id): ?array
    {
        return Db::one('SELECT ' . self::cols() . ' FROM users WHERE id = ?', [$id]);
    }

    /** Includes password_hash: only for sign-in. $identifier = ['email' => ..] or ['phone' => ..]. */
    public static function findByLoginWithHash(array $identifier): ?array
    {
        [$column, $value] = isset($identifier['email']) ? ['email', $identifier['email']] : ['phone', $identifier['phone']];
        return Db::one('SELECT ' . self::cols() . ", password_hash FROM users WHERE {$column} = ?", [$value]);
    }

    /** For each request: the user, plus when the password last changed (Unix seconds). */
    public static function findForSession(int $id): ?array
    {
        return Db::one('SELECT ' . self::cols() . ', UNIX_TIMESTAMP(password_changed_at) AS passwordChangedTs FROM users WHERE id = ?', [$id]);
    }

    public static function setPasswordAndActivate(int $id, string $hash): void
    {
        Db::exec("UPDATE users SET password_hash = ?, status = 'active', password_changed_at = NOW() WHERE id = ?", [$hash, $id]);
    }

    public static function touchLastLogin(int $id): void
    {
        Db::exec('UPDATE users SET last_login_at = NOW() WHERE id = ?', [$id]);
    }

    public static function list(array $q): array
    {
        $where = [];
        $params = [];
        if (!empty($q['role'])) { $where[] = 'role = ?'; $params[] = $q['role']; }
        if (($q['q'] ?? '') !== '') { $where[] = '(full_name LIKE ? OR email LIKE ? OR phone LIKE ?)'; $like = '%' . $q['q'] . '%'; array_push($params, $like, $like, $like); }
        return Db::query(
            'SELECT ' . self::cols() . ',
                    (SELECT COUNT(*) FROM resident_relatives rr WHERE rr.relative_user_id = users.id AND rr.active = 1) AS linkedResidents,
                    delete_requested_at IS NOT NULL AS deleteRequested, delete_requested_by AS deleteRequestedBy
               FROM users ' . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . "
              ORDER BY FIELD(role, 'admin', 'office', 'head_nurse', 'pharmacist', 'nurse', 'relative'), is_owner DESC, full_name",
            $params,
        );
    }

    /** Accounts someone asked the Owner to delete. A request lapses when the account is activated. */
    public static function deleteRequests(): array
    {
        return Db::query(
            "SELECT u.id, u.full_name, u.email, u.phone, u.role, u.created_at, u.delete_requested_at AS requestedAt, u.delete_reason AS reason,
                    b.full_name AS requestedByName, b.role AS requestedByRole,
                    (SELECT COUNT(*) FROM resident_relatives rr WHERE rr.relative_user_id = u.id AND rr.active = 1) AS linkedResidents
               FROM users u LEFT JOIN users b ON b.id = u.delete_requested_by
              WHERE u.delete_requested_at IS NOT NULL AND u.status = 'invited'
              ORDER BY u.delete_requested_at",
        );
    }

    public static function create(array $d): int
    {
        return Db::insert("INSERT INTO users (full_name, email, phone, role, status) VALUES (?, ?, ?, ?, 'invited')",
            [$d['fullName'], $d['email'] ?? null, $d['phone'] ?? null, $d['role']]);
    }

    public static function update(int $id, array $fields): void
    {
        $map = ['fullName' => 'full_name', 'email' => 'email', 'phone' => 'phone', 'role' => 'role', 'status' => 'status'];
        $keys = array_values(array_filter(array_keys($map), fn ($k) => array_key_exists($k, $fields)));
        if (!$keys) return;
        Db::exec('UPDATE users SET ' . implode(', ', array_map(fn ($k) => "{$map[$k]} = ?", $keys)) . ' WHERE id = ?',
            [...array_map(fn ($k) => $fields[$k], $keys), $id]);
    }

    public static function countActiveAdmins(): int
    {
        return (int) Db::value("SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'active'");
    }

    public static function findByIdWithHash(int $id): ?array
    {
        return Db::one('SELECT ' . self::cols() . ', password_hash FROM users WHERE id = ?', [$id]);
    }

    /** New password: sessions signed in before now stop working. */
    public static function updatePasswordHash(int $id, string $hash): void
    {
        Db::exec('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [$hash, $id]);
    }

    public static function getPhotoFile(int $id): ?string
    {
        return Db::value('SELECT photo_file FROM users WHERE id = ?', [$id]);
    }

    public static function setPhotoFile(int $id, ?string $file): void
    {
        Db::exec('UPDATE users SET photo_file = ? WHERE id = ?', [$file, $id]);
    }
}
