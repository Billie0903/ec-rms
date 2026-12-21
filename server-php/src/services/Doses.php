<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\DoseModel;
use App\Util;

/** The daily dose checklist and recording doses. */
final class Doses
{
    /** Every time of every medicine due on the day, with what was recorded (or nothing yet). Sorted by time, then bed. */
    public static function checklist(?string $date, ?int $residentId = null, ?int $nurseId = null): array
    {
        $today = Util::centerToday();
        $day = $date === 'yesterday' ? Util::dayBefore($today) : ($date ?: $today);
        $medicines = DoseModel::medicinesDueOn($day, $residentId, $nurseId);
        $byKey = [];
        foreach (DoseModel::recordedOn($day, array_map(fn ($m) => $m['medicationId'], $medicines)) as $d) $byKey["{$d['medicationId']}|{$d['time']}"] = $d;

        $stockDays = Stock::daysLeftForMedications(array_map(fn ($m) => (int) $m['medicationId'], $medicines));
        $doses = [];
        foreach ($medicines as $m) {
            $m['stockDaysLeft'] = $stockDays[(int) $m['medicationId']] ?? null;
            $times = $m['timesOfDay'];
            unset($m['timesOfDay']);
            foreach ($times as $time) $doses[] = [...$m, 'time' => $time, 'record' => $byKey["{$m['medicationId']}|{$time}"] ?? null];
        }
        // Same order as the Node app (ICU collation puts residents without a bed first).
        $bed = fn ($d) => $d['bedCode'] ?? '~';
        usort($doses, function ($a, $b) use ($bed) {
            if ($c = strcmp($a['time'], $b['time'])) return $c;
            [$x, $y] = [$bed($a), $bed($b)];
            if ($x === $y) return 0;
            if ($x === '~') return -1;
            if ($y === '~') return 1;
            return strcmp($x, $y);
        });
        $count = fn ($s) => count(array_filter($doses, fn ($d) => ($d['record']['status'] ?? null) === $s));
        $summary = ['total' => count($doses), 'given' => $count('given'), 'refused' => $count('refused'), 'missed' => $count('missed')];
        $summary['open'] = $summary['total'] - $summary['given'] - $summary['refused'] - $summary['missed'];
        return ['date' => $day, 'today' => $today, 'doses' => $doses, 'summary' => $summary];
    }

    /**
     * Record (or correct) one dose. Only today's and yesterday's doses can be recorded,
     * at one of the medicine's own times. Refused and missed need a short note.
     */
    public static function record(int $medicationId, array $d, array $actor, string $ip): ?array
    {
        $today = Util::centerToday();
        $date = $d['date'];
        $time = $d['time'];
        if ($date !== $today && $date !== Util::dayBefore($today)) {
            throw ApiError::badRequest("Only today's or yesterday's doses can be recorded.", [['field' => 'date', 'message' => 'Only today or yesterday.']]);
        }
        return Db::transaction(function () use ($medicationId, $d, $date, $time, $actor, $ip) {
            $med = DoseModel::findMedicationForDose($medicationId) ?? throw ApiError::notFound('Medicine not found.');
            if ($med['residentStatus'] !== 'active') throw ApiError::conflict('This resident is not at the center now.');
            if (!in_array($time, $med['timesOfDay'], true)) {
                throw ApiError::badRequest('This medicine is not due at that time.', [['field' => 'time', 'message' => "Not one of the medicine's times."]]);
            }
            if ($med['startDate'] > $date || ($med['endDate'] && $med['endDate'] < $date) || (!$med['active'] && !$med['endDate'])) {
                throw ApiError::badRequest('This medicine was not due on that day.', [['field' => 'date', 'message' => 'Not due on that day.']]);
            }
            $scheduledFor = "{$date} {$time}:00";
            $before = DoseModel::findDose($medicationId, $scheduledFor);
            DoseModel::upsertDose($medicationId, $scheduledFor, $d['status'], $d['note'] ?? null, (int) $actor['id']);
            Stock::onDose($medicationId, $scheduledFor, $before['status'] ?? null, $d['status'], (int) $actor['id']);
            Audit::record((int) $actor['id'], $before ? 'dose.correct' : 'dose.record', 'resident', (int) $med['residentId'],
                $before ? ['status' => $before['status'], 'note' => $before['note'] ?? null, 'recordedBy' => $before['recordedBy'] ?? null] : null,
                ['medicine' => $med['name'], 'medicationId' => $medicationId, 'scheduledFor' => $scheduledFor, 'status' => $d['status'], 'note' => $d['note'] ?? null], $ip);
            foreach (self::checklist($date, (int) $med['residentId'])['doses'] as $dose) {
                if ((int) $dose['medicationId'] === $medicationId && $dose['time'] === $time) return $dose;
            }
            return null;
        });
    }
}
