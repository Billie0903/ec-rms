<?php
declare(strict_types=1);

namespace App\Services;

use App\Config;
use App\Models\InviteModel;
use App\Util;

final class Invites
{
    /** A single-use activation link. Returned once, to show to the Admin. */
    public static function create(array $user, ?int $createdBy): string
    {
        $token = Util::generateToken();
        InviteModel::invalidateForUser((int) $user['id'], 'activate');
        InviteModel::create((int) $user['id'], Util::hashToken($token), Config::get('invite_ttl_hours') * 60, $createdBy);
        return Config::get('client_url') . "/activate/{$token}";
    }

    /** Email the link when the person has an email. The Admin can always copy it for Zalo. */
    public static function deliver(array $user, string $link): array
    {
        if (!$user['email']) return ['activationLink' => $link, 'emailSent' => false];
        return ['activationLink' => $link, 'emailSent' => Mail::activation($user['email'], $user['full_name'], $link)['sent']];
    }

    /** A single-use reset link (RESET_TTL_MINUTES). Older unused reset links stop working. */
    public static function createReset(array $user, ?int $createdBy): string
    {
        $token = Util::generateToken();
        InviteModel::invalidateForUser((int) $user['id'], 'reset');
        InviteModel::create((int) $user['id'], Util::hashToken($token), Config::get('reset_ttl_minutes'), $createdBy, 'reset');
        return Config::get('client_url') . "/reset-password/{$token}";
    }

    public static function deliverReset(array $user, string $link): array
    {
        if (!$user['email']) return ['sent' => false];
        return Mail::reset($user['email'], $user['full_name'], $link);
    }
}
