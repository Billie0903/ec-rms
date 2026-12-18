<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** Phone calls staff made to a resident's family (family_calls). */
final class CallModel
{
    private const SELECT = 'SELECT c.id, c.relative_user_id AS relativeUserId, c.contact_name AS contactName, c.phone, c.reason, c.outcome, c.note,
            c.called_at AS calledAt, u.full_name AS calledByName
       FROM family_calls c LEFT JOIN users u ON u.id = c.called_by';

    /** People staff can phone about a resident: emergency contacts first, then guardians, then the rest. */
    public static function contactsFor(int $residentId): array
    {
        $rows = Db::query(
            'SELECT u.id AS userId, u.full_name AS fullName, u.phone, u.email, rr.relationship, rr.access_level AS accessLevel,
                    rr.is_emergency_contact AS isEmergencyContact, rr.is_legal_guardian AS isLegalGuardian
               FROM resident_relatives rr JOIN users u ON u.id = rr.relative_user_id
              WHERE rr.resident_id = ? AND rr.active = 1
              ORDER BY rr.is_emergency_contact DESC, rr.is_legal_guardian DESC, u.full_name',
            [$residentId]);
        return array_map(fn ($r) => [...$r, 'isEmergencyContact' => (bool) $r['isEmergencyContact'], 'isLegalGuardian' => (bool) $r['isLegalGuardian']], $rows);
    }

    public static function listForResident(int $residentId, int $limit = 50): array
    {
        return Db::query(self::SELECT . ' WHERE c.resident_id = ? ORDER BY c.called_at DESC, c.id DESC LIMIT ?', [$residentId, $limit]);
    }

    public static function create(array $d): int
    {
        return Db::insert(
            'INSERT INTO family_calls (resident_id, relative_user_id, contact_name, phone, reason, outcome, note, called_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [$d['residentId'], $d['relativeUserId'] ?? null, $d['contactName'], $d['phone'], $d['reason'], $d['outcome'], $d['note'] ?? null, $d['calledBy']]);
    }

    public static function findById(int $id): ?array
    {
        return Db::one(self::SELECT . ' WHERE c.id = ?', [$id]);
    }
}
