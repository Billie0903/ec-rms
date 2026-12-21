<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Permissions;

/** The "Phân quyền" board: which role may do what. Every change goes into the audit log. */
final class RolePermissions
{
    public static function board(): array
    {
        $groups = array_map(fn ($g) => [
            'key' => $g['key'],
            'label' => $g['label'],
            'items' => array_map(fn ($i) => [
                'key' => $i['key'],
                'label' => $i['label'],
                'needs' => $i['needs'] ?? [],
                'medical' => $i['medical'] ?? false,
            ], $g['items']),
        ], Permissions::CATALOG);
        $cells = [];
        foreach (Permissions::ROLES as $role) {
            foreach (array_keys(Permissions::TABLE) as $p) {
                $cells[$role][$p] = [
                    'on' => Permissions::can($role, $p),
                    'default' => Permissions::isDefault($role, $p),
                    'locked' => !Permissions::editable($role, $p),
                ];
            }
        }
        return ['roles' => Permissions::ROLES, 'editableRoles' => Permissions::EDITABLE_ROLES, 'groups' => $groups, 'cells' => $cells];
    }

    /** Flip one switch (and what depends on it). Returns the board and the permissions that changed. */
    public static function set(string $role, string $permission, bool $allowed, array $actor, string $ip): array
    {
        if (!isset(Permissions::TABLE[$permission])) throw ApiError::badRequest('Unknown permission.');
        if (!Permissions::editable($role, $permission)) throw ApiError::forbidden('This switch is locked.');

        $changed = Db::transaction(function () use ($role, $permission, $allowed, $actor, $ip) {
            $before = [];
            foreach (array_keys(Permissions::TABLE) as $p) $before[$p] = Permissions::can($role, $p);
            $after = Permissions::applySwitch($before, $permission, $allowed);
            $changed = [];
            foreach ($after as $p => $on) {
                if ($on === $before[$p]) continue;
                if (!Permissions::editable($role, $p)) {
                    throw ApiError::conflict("This needs “{$p}”, which is locked for this role.");
                }
                $changed[$p] = $on;
            }
            foreach ($changed as $p => $on) self::store($role, $p, $on, (int) $actor['id']);
            if ($changed) {
                Audit::record((int) $actor['id'], 'permissions.change', 'role', null,
                    ['role' => $role] + array_map(fn ($on) => !$on, $changed), ['role' => $role] + $changed, $ip);
            }
            return $changed;
        });
        Permissions::setOverrides(null);
        return ['changed' => $changed, 'board' => self::board()];
    }

    /** Back to the defaults for one role, or for every role. */
    public static function reset(?string $role, array $actor, string $ip): array
    {
        $roles = $role ? [$role] : Permissions::EDITABLE_ROLES;
        foreach ($roles as $r) if (!in_array($r, Permissions::EDITABLE_ROLES, true)) throw ApiError::forbidden('This role cannot be changed.');
        Db::transaction(function () use ($roles, $actor, $ip) {
            foreach ($roles as $r) {
                $diff = [];
                foreach (array_keys(Permissions::TABLE) as $p) {
                    if (Permissions::can($r, $p) !== Permissions::isDefault($r, $p)) $diff[$p] = Permissions::isDefault($r, $p);
                }
                Db::exec('DELETE FROM role_permissions WHERE role = ?', [$r]);
                if ($diff) {
                    Audit::record((int) $actor['id'], 'permissions.reset', 'role', null,
                        ['role' => $r] + array_map(fn ($on) => !$on, $diff), ['role' => $r] + $diff, $ip);
                }
            }
        });
        Permissions::setOverrides(null);
        return self::board();
    }

    private static function store(string $role, string $permission, bool $on, int $actorId): void
    {
        if ($on === Permissions::isDefault($role, $permission)) {
            Db::exec('DELETE FROM role_permissions WHERE role = ? AND permission = ?', [$role, $permission]);
            return;
        }
        Db::exec('INSERT INTO role_permissions (role, permission, allowed, updated_by) VALUES (?, ?, ?, ?)
                  ON DUPLICATE KEY UPDATE allowed = VALUES(allowed), updated_by = VALUES(updated_by)',
            [$role, $permission, $on ? 1 : 0, $actorId]);
    }
}
