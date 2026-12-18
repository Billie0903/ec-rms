<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Auth;
use App\Config;
use App\Db;
use App\Models\InviteModel;
use App\Models\UserModel;
use App\Util;

final class AuthService
{
    private const COST = 12;

    public static function hashPassword(string $password): string
    {
        return password_hash($password, PASSWORD_BCRYPT, ['cost' => self::COST]);
    }

    /** bcrypt hashes from the Node app start with $2b$ or $2a$; PHP reads both. */
    public static function verify(string $password, ?string $hash): bool
    {
        // Compared against a fixed hash when the account is unknown, so timing doesn't reveal which accounts exist.
        static $dummy = '$2y$12$hzmex3gluq/AGt0KURT8VevaJVfjGYELvwUPH81xNjTLS/OoXTbsO';
        return password_verify($password, $hash ?: $dummy) && (bool) $hash;
    }

    private static function publicUser(array $u): array
    {
        unset($u['password_hash']);
        return $u;
    }

    public static function login(array $d, string $ip): array
    {
        $user = UserModel::findByLoginWithHash($d['identifier']);
        $ok = self::verify($d['password'], $user['password_hash'] ?? null);
        if (!$user || !$ok || !$user['password_hash']) throw ApiError::unauthorized('Email, phone number or password is incorrect.');
        if ($user['status'] === 'disabled') throw ApiError::forbidden('This account has been disabled. Please contact the center.');
        UserModel::touchLastLogin((int) $user['id']);
        Audit::record((int) $user['id'], 'auth.login', 'user', (int) $user['id'], ip: $ip);
        return ['user' => self::publicUser($user), 'token' => Auth::sign($user)];
    }

    public static function checkInvite(string $token): array
    {
        $invite = InviteModel::findValidByTokenHash(Util::hashToken($token));
        self::assertInviteUsable($invite);
        return ['fullName' => $invite['full_name'], 'email' => $invite['email'], 'phone' => $invite['phone'], 'role' => $invite['role']];
    }

    public static function activate(array $d, string $ip): array
    {
        $hash = self::hashPassword($d['password']);
        $user = Db::transaction(function () use ($d, $hash, $ip) {
            $invite = InviteModel::findValidByTokenHash(Util::hashToken($d['token']));
            self::assertInviteUsable($invite);
            $uid = (int) $invite['user_id'];
            UserModel::setPasswordAndActivate($uid, $hash);
            InviteModel::markUsed((int) $invite['id']);
            Audit::record($uid, 'auth.activate', 'user', $uid, ip: $ip);
            return UserModel::findById($uid);
        });
        return ['user' => $user, 'token' => Auth::sign($user)];
    }

    private static function assertInviteUsable(?array $invite): void
    {
        if (!$invite) throw ApiError::notFound('This activation link is not valid.');
        if ($invite['used_at']) throw ApiError::gone('This activation link has already been used. Please log in.');
        if ($invite['expired']) throw ApiError::gone('This activation link has expired. Please ask the center for a new one.');
        if ($invite['user_status'] === 'disabled') throw ApiError::forbidden('This account has been disabled.');
    }

    public static function changePassword(int $userId, array $d, string $ip): array
    {
        $user = UserModel::findByIdWithHash($userId);
        if (!$user || $user['status'] !== 'active') throw ApiError::unauthorized();
        if (!$user['password_hash'] || !self::verify($d['currentPassword'], $user['password_hash'])) {
            throw ApiError::badRequest('Current password is incorrect.', [['field' => 'currentPassword', 'message' => 'Current password is incorrect.']]);
        }
        $hash = self::hashPassword($d['newPassword']);
        Db::transaction(function () use ($user, $hash, $ip) {
            UserModel::updatePasswordHash((int) $user['id'], $hash);
            Audit::record((int) $user['id'], 'auth.change_password', 'user', (int) $user['id'], ip: $ip);
        });
        // Other devices are signed out; this one gets a fresh session (signed one second later than the change).
        return ['token' => Auth::sign($user)];
    }

    /** Same answer whether or not the account exists, so nobody can probe for accounts. */
    public static function forgotPassword(array $d, string $ip): array
    {
        $user = UserModel::findByLoginWithHash($d['identifier']);
        if ($user && $user['status'] === 'active' && $user['email']) {
            $link = Db::transaction(function () use ($user, $ip) {
                $l = Invites::createReset($user, null);
                Audit::record((int) $user['id'], 'auth.reset_requested', 'user', (int) $user['id'], ip: $ip);
                return $l;
            });
            // Sent after the response, so a slow mail server does not show that this account exists.
            \App\App::afterResponse(fn () => Invites::deliverReset($user, $link));
        }
        return ['centerPhone' => Config::get('center_phone') ?: null];
    }

    public static function checkReset(string $token): array
    {
        $link = InviteModel::findValidByTokenHash(Util::hashToken($token), 'reset');
        self::assertResetUsable($link);
        return ['fullName' => $link['full_name']];
    }

    public static function resetPassword(array $d, string $ip): array
    {
        $hash = self::hashPassword($d['password']);
        $user = Db::transaction(function () use ($d, $hash, $ip) {
            $link = InviteModel::findValidByTokenHash(Util::hashToken($d['token']), 'reset');
            self::assertResetUsable($link);
            $uid = (int) $link['user_id'];
            UserModel::updatePasswordHash($uid, $hash);
            InviteModel::markUsed((int) $link['id']);
            InviteModel::invalidateForUser($uid, 'reset');
            Audit::record($uid, 'auth.reset_password', 'user', $uid, ip: $ip);
            return UserModel::findById($uid);
        });
        return ['user' => $user, 'token' => Auth::sign($user)];
    }

    private static function assertResetUsable(?array $link): void
    {
        if (!$link) throw ApiError::notFound('This reset link is not valid.');
        if ($link['used_at']) throw ApiError::gone('This reset link has already been used.');
        if ($link['expired']) throw ApiError::gone('This reset link has expired. Please ask for a new one.');
        if ($link['user_status'] !== 'active') throw ApiError::forbidden('This account cannot sign in. Please contact the center.');
    }
}
