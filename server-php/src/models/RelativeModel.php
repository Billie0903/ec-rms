<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;
use App\Util;

/** resident_relatives: which relative account may see which resident, and how much. */
final class RelativeModel
{
    private static function select(): string
    {
        return 'SELECT rr.id, rr.resident_id AS residentId, rr.relative_user_id AS relativeUserId,
         u.full_name AS fullName, u.email, u.phone, u.status AS accountStatus, ' . Util::userPhotoUrlSql('u') . ' AS photoUrl,
         rr.relationship, rr.access_level AS accessLevel, rr.photo_consent AS photoConsent,
         rr.is_emergency_contact AS isEmergencyContact, rr.is_legal_guardian AS isLegalGuardian,
         rr.consent_recorded_at AS consentRecordedAt, cb.full_name AS consentRecordedByName, rr.consent_note AS consentNote,
         rr.active, rr.created_at AS createdAt
    FROM resident_relatives rr
    JOIN users u ON u.id = rr.relative_user_id
    LEFT JOIN users cb ON cb.id = rr.consent_recorded_by';
    }

    private static function bools(?array $r): ?array
    {
        if (!$r) return null;
        foreach (['isEmergencyContact', 'isLegalGuardian', 'active', 'photoConsent'] as $k) $r[$k] = (bool) $r[$k];
        return $r;
    }

    public static function listForResident(int $residentId): array
    {
        return array_map([self::class, 'bools'], Db::query(self::select() . ' WHERE rr.resident_id = ? ORDER BY rr.active DESC, rr.is_legal_guardian DESC, u.full_name', [$residentId]));
    }

    public static function findById(int $id): ?array
    {
        return self::bools(Db::one(self::select() . ' WHERE rr.id = ?', [$id]));
    }

    public static function findByPair(int $residentId, int $userId): ?array
    {
        return self::bools(Db::one(self::select() . ' WHERE rr.resident_id = ? AND rr.relative_user_id = ?', [$residentId, $userId]));
    }

    public static function create(int $residentId, int $userId, array $d, int $recordedBy): int
    {
        return Db::insert(
            'INSERT INTO resident_relatives (resident_id, relative_user_id, relationship, access_level, photo_consent, is_emergency_contact, is_legal_guardian,
                                     consent_recorded_at, consent_recorded_by, consent_note)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)',
            [$residentId, $userId, $d['relationship'], $d['accessLevel'], $d['photoConsent'], $d['isEmergencyContact'], $d['isLegalGuardian'], $recordedBy, $d['consentNote'] ?? null]);
    }

    /** Re-link a previously unlinked relative with fresh consent. */
    public static function reactivate(int $id, array $d, int $recordedBy): void
    {
        Db::exec(
            'UPDATE resident_relatives SET active = 1, relationship = ?, access_level = ?, photo_consent = ?, is_emergency_contact = ?, is_legal_guardian = ?,
                    consent_recorded_at = NOW(), consent_recorded_by = ?, consent_note = ? WHERE id = ?',
            [$d['relationship'], $d['accessLevel'], $d['photoConsent'], $d['isEmergencyContact'], $d['isLegalGuardian'], $recordedBy, $d['consentNote'] ?? null, $id]);
    }

    public static function update(int $id, array $d): void
    {
        $map = ['relationship' => 'relationship', 'accessLevel' => 'access_level', 'photoConsent' => 'photo_consent',
            'isEmergencyContact' => 'is_emergency_contact', 'isLegalGuardian' => 'is_legal_guardian', 'active' => 'active'];
        $keys = array_values(array_filter(array_keys($map), fn ($k) => array_key_exists($k, $d) && $d[$k] !== null));
        if (!$keys) return;
        Db::exec('UPDATE resident_relatives SET ' . implode(', ', array_map(fn ($k) => "{$map[$k]} = ?", $keys)) . ' WHERE id = ?',
            [...array_map(fn ($k) => $d[$k], $keys), $id]);
    }

    // ---------- Family (relative) access: always filtered by an active link ----------

    public static function listLinkedResidents(int $userId): array
    {
        return Db::query(
            'SELECT r.id, r.full_name AS fullName, ' . Util::residentPhotoUrlSql() . ' AS photoUrl, crm.code AS room, r.status,
                    TIMESTAMPDIFF(YEAR, r.date_of_birth, CURDATE()) AS age, rr.relationship, rr.access_level AS accessLevel
               FROM resident_relatives rr JOIN residents r ON r.id = rr.resident_id ' . ResidentModel::CURRENT_BED_JOIN . "
              WHERE rr.relative_user_id = ? AND rr.active = 1 AND r.status <> 'archived'
              ORDER BY r.full_name",
            [$userId]);
    }

    public static function findActiveLink(int $residentId, int $userId): ?array
    {
        $row = Db::one(
            "SELECT rr.access_level AS accessLevel, rr.relationship, rr.photo_consent AS photoConsent
               FROM resident_relatives rr JOIN residents r ON r.id = rr.resident_id
              WHERE rr.resident_id = ? AND rr.relative_user_id = ? AND rr.active = 1 AND r.status <> 'archived'",
            [$residentId, $userId]);
        if ($row) $row['photoConsent'] = (bool) $row['photoConsent'];
        return $row;
    }
}
