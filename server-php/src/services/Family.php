<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\CareModel;
use App\Models\HealthModel;
use App\Models\PhotoModel;
use App\Models\RelativeModel;
use App\Models\ResidentModel;
use App\Util;

/**
 * Everything a relative sees goes through here. Access is decided on the
 * server from resident_relatives; the React app only hides what it never receives.
 */
final class Family
{
    public static function listResidents(array $user): array
    {
        return RelativeModel::listLinkedResidents((int) $user['id']);
    }

    public static function getResident(int $residentId, array $user): array
    {
        return self::view($residentId, self::findLink($residentId, $user));
    }

    /** 404, not 403: don't reveal whether another resident exists. */
    public static function findLink(int $residentId, array $user): array
    {
        return RelativeModel::findActiveLink($residentId, (int) $user['id']) ?? throw ApiError::notFound('Resident not found.');
    }

    /** Weekly photos: only with full access AND photo consent. */
    public static function photoUpdates(int $residentId, array $link): ?array
    {
        if ($link['accessLevel'] !== 'full' || !$link['photoConsent']) return null;
        return array_map(fn ($p) => ['id' => $p['id'], 'caption' => $p['caption'], 'createdAt' => $p['createdAt'], 'expiresAt' => $p['expiresAt'], 'url' => Util::photoUpdateUrl($p['id'])],
            PhotoModel::listForResident($residentId, 30));
    }

    /** Exactly what a relative with this link may see. */
    public static function view(int $residentId, array $link): array
    {
        $r = ResidentModel::findById($residentId);
        $resident = [
            'id' => $r['id'], 'fullName' => $r['fullName'], 'age' => $r['age'], 'gender' => $r['gender'], 'room' => $r['room'], 'photoUrl' => $r['photoUrl'],
            'status' => $r['status'], 'admissionDate' => $r['admissionDate'],
            // Who looks after them: name and (optional) photo only.
            'primaryNurse' => $r['primaryNurseId'] ? ['name' => $r['primaryNurseName'], 'photoUrl' => $r['primaryNursePhotoUrl']] : null,
        ];
        $out = [
            'resident' => $resident, 'relationship' => $link['relationship'], 'accessLevel' => $link['accessLevel'],
            'schedules' => CareModel::listSchedules($residentId, 'upcoming'),
            'summaries' => Db::query(
                'SELECT id, week_start AS weekStart, content, published_at AS publishedAt
                   FROM weekly_summaries WHERE resident_id = ? AND published_at IS NOT NULL
                  ORDER BY week_start DESC LIMIT 8', [$residentId]),
        ];
        // Left out entirely without full access and photo consent.
        $photos = self::photoUpdates($residentId, $link);
        if ($photos !== null) { $out['photoUpdates'] = $photos; $out['photoKeepDays'] = PhotoModel::retentionDays(); }

        if ($link['accessLevel'] === 'full') {
            $out['resident'] = [...$resident, 'mobilityLevel' => $r['mobilityLevel'], 'dietNotes' => $r['dietNotes'],
                'primaryDoctor' => $r['primaryDoctor'], 'preferredHospital' => $r['preferredHospital']];
            $out['allergies'] = array_map(fn ($a) => Util::pick($a, ['id', 'allergen', 'type', 'reaction', 'severity']), HealthModel::listAllergies($residentId));
            $out['conditions'] = array_map(fn ($c) => Util::pick($c, ['id', 'name', 'sinceDate']), HealthModel::listConditions($residentId));
            $out['medications'] = array_map(fn ($m) => Util::pick($m, ['id', 'name', 'dosage', 'route', 'timesOfDay', 'instructions']), CareModel::listMedications($residentId, false));
            $out['vitals'] = array_map(function ($v) { unset($v['recordedByName']); return $v; }, CareModel::listVitals($residentId, 14));
            // Only notes staff marked as visible to family; never internal notes.
            $notes = array_values(array_filter(CareModel::listCareNotes($residentId, null), fn ($n) => $n['visibleToFamily']));
            $out['careNotes'] = array_map(fn ($n) => Util::pick($n, ['id', 'category', 'note', 'createdAt']), array_slice($notes, 0, 30));
        }
        return $out;
    }
}
