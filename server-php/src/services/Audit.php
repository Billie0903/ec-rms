<?php
declare(strict_types=1);

namespace App\Services;

use App\Db;

/** Append-only audit log. Keep health details out of `action`; before/after only for record edits. */
final class Audit
{
    public static function record(?int $actorId, string $action, string $entityType, ?int $entityId = null, ?array $before = null, ?array $after = null, ?string $ip = null): void
    {
        $json = fn ($v) => $v === null ? null : json_encode((object) $v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        Db::exec('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, before_data, after_data, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [$actorId, $action, $entityType, $entityId, $json($before), $json($after), $ip]);
    }

    public static function list(array $q): array
    {
        $where = [];
        $params = [];
        if (!empty($q['action'])) { $where[] = 'a.action LIKE ?'; $params[] = $q['action'] . '%'; }
        if (!empty($q['entityType'])) { $where[] = 'a.entity_type = ?'; $params[] = $q['entityType']; }
        if (!empty($q['actorId'])) { $where[] = 'a.actor_user_id = ?'; $params[] = $q['actorId']; }
        if (!empty($q['from'])) { $where[] = 'a.created_at >= ?'; $params[] = $q['from'] . ' 00:00:00'; }
        if (!empty($q['to'])) { $where[] = 'a.created_at <= ?'; $params[] = $q['to'] . ' 23:59:59'; }
        $whereSql = $where ? 'WHERE ' . implode(' AND ', $where) : '';
        $total = (int) Db::value("SELECT COUNT(*) FROM audit_logs a {$whereSql}", $params);
        $rows = Db::query(
            "SELECT a.id, a.action, a.entity_type AS entityType, a.entity_id AS entityId, a.before_data AS beforeData, a.after_data AS afterData,
                    a.ip_address AS ipAddress, a.created_at AS createdAt, a.actor_user_id AS actorId, u.full_name AS actorName, u.role AS actorRole
               FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
               {$whereSql} ORDER BY a.id DESC LIMIT ? OFFSET ?",
            [...$params, $q['pageSize'], ($q['page'] - 1) * $q['pageSize']]);
        foreach ($rows as &$r) { $r['beforeData'] = Db::json($r['beforeData'], false); $r['afterData'] = Db::json($r['afterData'], false); }
        return ['rows' => $rows, 'meta' => ['page' => $q['page'], 'pageSize' => $q['pageSize'], 'total' => $total, 'totalPages' => max(1, (int) ceil($total / $q['pageSize']))]];
    }
}
