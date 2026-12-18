<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** Activation and reset links. purpose 'activate' (first password) or 'reset'; a link only works for its own purpose. */
final class InviteModel
{
    public static function findValidByTokenHash(string $hash, string $purpose = 'activate'): ?array
    {
        return Db::one(
            'SELECT i.id, i.user_id, i.expires_at, i.used_at, (i.expires_at <= NOW()) AS expired,
                    u.full_name, u.email, u.phone, u.role, u.status AS user_status
               FROM account_invites i JOIN users u ON u.id = i.user_id
              WHERE i.token_hash = ? AND i.purpose = ?',
            [$hash, $purpose],
        );
    }

    public static function markUsed(int $id): void
    {
        Db::exec('UPDATE account_invites SET used_at = NOW() WHERE id = ?', [$id]);
    }

    public static function create(int $userId, string $hash, int $ttlMinutes, ?int $createdBy, string $purpose = 'activate'): int
    {
        return Db::insert('INSERT INTO account_invites (user_id, purpose, token_hash, expires_at, created_by) VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE, ?)',
            [$userId, $purpose, $hash, $ttlMinutes, $createdBy]);
    }

    /** Older unused links stop working when a new one is issued. */
    public static function invalidateForUser(int $userId, string $purpose = 'activate'): void
    {
        Db::exec('UPDATE account_invites SET expires_at = NOW() WHERE user_id = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW()', [$userId, $purpose]);
    }
}
