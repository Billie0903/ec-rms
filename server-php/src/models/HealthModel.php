<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;

/** Allergies and health conditions: small child tables of residents. */
final class HealthModel
{
    public static function listAllergies(int $residentId): array
    {
        return Db::query("SELECT id, resident_id AS residentId, allergen, type, reaction, severity, created_at AS createdAt
            FROM allergies WHERE resident_id = ? ORDER BY FIELD(severity, 'severe', 'moderate', 'mild'), allergen", [$residentId]);
    }

    public static function findAllergy(int $id): ?array
    {
        return Db::one('SELECT id, resident_id AS residentId, allergen, type, reaction, severity FROM allergies WHERE id = ?', [$id]);
    }

    public static function createAllergy(int $residentId, array $d): int
    {
        return Db::insert('INSERT INTO allergies (resident_id, allergen, type, reaction, severity) VALUES (?, ?, ?, ?, ?)',
            [$residentId, $d['allergen'], $d['type'], $d['reaction'] ?? null, $d['severity']]);
    }

    public static function updateAllergy(int $id, array $d): void
    {
        Db::exec('UPDATE allergies SET allergen = ?, type = ?, reaction = ?, severity = ? WHERE id = ?',
            [$d['allergen'], $d['type'], $d['reaction'] ?? null, $d['severity'], $id]);
    }

    public static function deleteAllergy(int $id): void
    {
        Db::exec('DELETE FROM allergies WHERE id = ?', [$id]);
    }

    public static function listConditions(int $residentId): array
    {
        return Db::query('SELECT id, resident_id AS residentId, name, since_date AS sinceDate, notes, created_at AS createdAt
            FROM health_conditions WHERE resident_id = ? ORDER BY since_date IS NULL, since_date DESC, name', [$residentId]);
    }

    public static function findCondition(int $id): ?array
    {
        return Db::one('SELECT id, resident_id AS residentId, name, since_date AS sinceDate, notes FROM health_conditions WHERE id = ?', [$id]);
    }

    public static function createCondition(int $residentId, array $d): int
    {
        return Db::insert('INSERT INTO health_conditions (resident_id, name, since_date, notes) VALUES (?, ?, ?, ?)',
            [$residentId, $d['name'], $d['sinceDate'] ?? null, $d['notes'] ?? null]);
    }

    public static function updateCondition(int $id, array $d): void
    {
        Db::exec('UPDATE health_conditions SET name = ?, since_date = ?, notes = ? WHERE id = ?', [$d['name'], $d['sinceDate'] ?? null, $d['notes'] ?? null, $id]);
    }

    public static function deleteCondition(int $id): void
    {
        Db::exec('DELETE FROM health_conditions WHERE id = ?', [$id]);
    }
}
