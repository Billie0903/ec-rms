<?php
declare(strict_types=1);

namespace App\Models;

use App\Db;
use App\Util;

final class ResidentModel
{
    /** Joins a resident's current bed (if any). Use with alias r for residents. */
    public const CURRENT_BED_JOIN = '
  LEFT JOIN bed_assignments cba ON cba.current_resident = r.id
  LEFT JOIN beds cb ON cb.id = cba.bed_id
  LEFT JOIN rooms crm ON crm.id = cb.room_id';

    private const SORT = ['name' => 'r.full_name', 'room' => 'crm.code', 'admissionDate' => 'r.admission_date', 'age' => 'r.date_of_birth'];

    private const COLUMNS = [
        'fullName' => 'full_name', 'dateOfBirth' => 'date_of_birth', 'gender' => 'gender',
        'admissionDate' => 'admission_date', 'status' => 'status', 'mobilityLevel' => 'mobility_level', 'fallRisk' => 'fall_risk',
        'dietNotes' => 'diet_notes', 'cognitiveStatus' => 'cognitive_status', 'primaryDoctor' => 'primary_doctor',
        'preferredHospital' => 'preferred_hospital',
    ];

    private static function select(): string
    {
        return 'SELECT r.id, r.resident_code AS residentCode, r.full_name AS fullName, r.date_of_birth AS dateOfBirth,
         TIMESTAMPDIFF(YEAR, r.date_of_birth, CURDATE()) AS age, r.gender, ' . Util::residentPhotoUrlSql() . ' AS photoUrl, crm.code AS room,
         cb.id AS bedId, cb.code AS bedCode, crm.id AS roomId, crm.room_type AS roomType, cba.start_at AS bedSince,
         r.admission_date AS admissionDate, r.status, r.mobility_level AS mobilityLevel, r.fall_risk AS fallRisk,
         r.diet_notes AS dietNotes, r.cognitive_status AS cognitiveStatus, r.primary_doctor AS primaryDoctor,
         r.preferred_hospital AS preferredHospital, r.archived_at AS archivedAt,
         r.primary_nurse_id AS primaryNurseId, pn.full_name AS primaryNurseName, ' . Util::userPhotoUrlSql('pn') . ' AS primaryNursePhotoUrl,
         r.created_at AS createdAt, r.updated_at AS updatedAt
    FROM residents r' . self::CURRENT_BED_JOIN . '
    LEFT JOIN users pn ON pn.id = r.primary_nurse_id';
    }

    public static function list(array $q): array
    {
        $where = [];
        $params = [];
        if (($q['q'] ?? '') !== '') {
            $where[] = '(r.full_name LIKE ? OR r.resident_code LIKE ? OR cb.code LIKE ?)';
            $like = '%' . $q['q'] . '%';
            array_push($params, $like, $like, $like);
        }
        $status = $q['status'] ?? null;
        if (!$status) $where[] = "r.status <> 'archived'";
        elseif ($status !== 'all') { $where[] = 'r.status = ?'; $params[] = $status; }
        if (!empty($q['fallRisk'])) { $where[] = 'r.fall_risk = ?'; $params[] = $q['fallRisk']; }
        if (($q['bed'] ?? null) === 'none') $where[] = "cba.id IS NULL AND r.status IN ('active', 'hospital')";
        $nurse = $q['nurseId'] ?? null;
        if ($nurse === 'none') $where[] = "r.primary_nurse_id IS NULL AND r.status IN ('active', 'hospital')";
        elseif ($nurse) { $where[] = 'r.primary_nurse_id = ?'; $params[] = $nurse; }
        if (!empty($q['roomId'])) { $where[] = 'crm.id = ?'; $params[] = $q['roomId']; }

        $whereSql = $where ? 'WHERE ' . implode(' AND ', $where) : '';
        $dir = ($q['order'] ?? 'asc') === 'desc' ? 'DESC' : 'ASC';
        $sort = $q['sort'] ?? 'name';
        if ($sort === 'age') $dir = $dir === 'ASC' ? 'DESC' : 'ASC'; // older first = earlier date
        $orderSql = $sort === 'room'
            ? "ORDER BY crm.code IS NULL, crm.code {$dir}, cb.position {$dir}, r.id ASC"
            : 'ORDER BY ' . self::SORT[$sort] . ' IS NULL, ' . self::SORT[$sort] . " {$dir}, r.id ASC";

        $total = (int) Db::value('SELECT COUNT(*) FROM residents r ' . self::CURRENT_BED_JOIN . " {$whereSql}", $params);
        $rows = Db::query(self::select() . " {$whereSql} {$orderSql} LIMIT ? OFFSET ?", [...$params, $q['pageSize'], ($q['page'] - 1) * $q['pageSize']]);
        return ['rows' => $rows, 'total' => $total];
    }

    public static function findById(int $id): ?array
    {
        return Db::one(self::select() . ' WHERE r.id = ?', [$id]);
    }

    public static function create(array $d, int $createdBy): int
    {
        $cols = array_values(array_filter(array_keys(self::COLUMNS), fn ($k) => array_key_exists($k, $d)));
        // Temporary unique code, replaced with RS-0001 style once the id is known.
        $temp = 'T' . substr(bin2hex(random_bytes(9)), 0, 18);
        $id = Db::insert('INSERT INTO residents (resident_code, created_by, ' . implode(', ', array_map(fn ($k) => self::COLUMNS[$k], $cols)) . ')
            VALUES (?, ?' . str_repeat(', ?', count($cols)) . ')', [$temp, $createdBy, ...array_map(fn ($k) => $d[$k], $cols)]);
        Db::exec('UPDATE residents SET resident_code = ? WHERE id = ?', ['RS-' . str_pad((string) $id, 4, '0', STR_PAD_LEFT), $id]);
        return $id;
    }

    public static function update(int $id, array $d): void
    {
        $cols = array_values(array_filter(array_keys(self::COLUMNS), fn ($k) => array_key_exists($k, $d)));
        if (!$cols) return;
        Db::exec('UPDATE residents SET ' . implode(', ', array_map(fn ($k) => self::COLUMNS[$k] . ' = ?', $cols)) . ' WHERE id = ?',
            [...array_map(fn ($k) => $d[$k], $cols), $id]);
    }

    public static function setArchived(int $id, bool $archived): void
    {
        Db::exec($archived
            ? "UPDATE residents SET status = 'archived', archived_at = NOW() WHERE id = ?"
            : "UPDATE residents SET status = 'active', archived_at = NULL WHERE id = ?", [$id]);
    }
}
