<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Config;
use App\Db;
use App\Models\UserModel;

/**
 * First setup without SSH. While config.php has a setup_token, the person who set it can:
 * - create the Owner (main Admin) account once, when there is no Owner yet;
 * - get a new activation or reset link for the Owner, if the Owner is locked out
 *   (the website has no account above the Owner, on purpose).
 * Both answer 404 when setup_token is empty, so they do not exist on a finished install.
 */
final class Setup
{
    public static function checkToken(mixed $token): void
    {
        $expected = (string) Config::get('setup_token');
        if ($expected === '') throw ApiError::notFound('Route does not exist.');
        if (strlen($expected) < 20) throw ApiError::forbidden('setup_token in config.php must be at least 20 characters.');
        if (!is_string($token) || !hash_equals($expected, $token)) throw ApiError::forbidden('Wrong setup token.');
    }

    public static function createOwner(array $d, string $ip): array
    {
        self::checkToken($d['token'] ?? null);
        [$user, $link] = Db::transaction(function () use ($d, $ip) {
            if (Db::value('SELECT COUNT(*) FROM users WHERE is_owner = 1')) throw ApiError::conflict('The Owner account already exists.');
            $id = UserModel::create([...$d, 'role' => 'admin']);
            Db::exec('UPDATE users SET is_owner = 1 WHERE id = ?', [$id]);
            $u = UserModel::findById($id);
            $link = Invites::create($u, null);
            Audit::record(null, 'user.create_owner', 'user', $id, after: ['role' => 'admin'], ip: $ip);
            return [$u, $link];
        });
        return ['user' => $user, ...Invites::deliver($user, $link)];
    }

    public static function ownerLink(array $d, string $ip): array
    {
        self::checkToken($d['token'] ?? null);
        $owner = Db::one('SELECT id FROM users WHERE is_owner = 1') ?? throw ApiError::notFound('There is no Owner account yet.');
        $u = UserModel::findById((int) $owner['id']);
        return Db::transaction(function () use ($u, $ip) {
            if ($u['status'] === 'invited') {
                $link = Invites::create($u, null);
                Audit::record(null, 'user.resend_invite', 'user', (int) $u['id'], ip: $ip);
                return Invites::deliver($u, $link);
            }
            // A locked-out Owner is enabled again; the new password is set from the link.
            Db::exec("UPDATE users SET status = 'active' WHERE id = ?", [(int) $u['id']]);
            $link = Invites::createReset($u, null);
            Audit::record(null, 'user.owner_password_reset', 'user', (int) $u['id'], ip: $ip);
            return ['resetLink' => $link];
        });
    }
}
