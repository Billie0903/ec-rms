<?php
declare(strict_types=1);

namespace App\Services;

use App\ApiError;
use App\Db;
use App\Models\CallModel;

/** The tab staff use to phone a family. */
final class Calls
{
    /** Who to call (emergency contacts first) and the calls so far. */
    public static function overview(int $residentId): array
    {
        Residents::assertExists($residentId);
        return ['contacts' => CallModel::contactsFor($residentId), 'calls' => CallModel::listForResident($residentId)];
    }

    /** For a linked relative the name and number come from their account unless staff dialled another number. */
    public static function log(int $residentId, array $d, array $actor, string $ip): ?array
    {
        Residents::assertEditable($residentId);
        return Db::transaction(function () use ($residentId, $d, $actor, $ip) {
            $contactName = $d['contactName'] ?? null;
            $phone = $d['phone'] ?? null;
            $relativeId = $d['relativeUserId'] ?? null;
            if ($relativeId) {
                $contact = null;
                foreach (CallModel::contactsFor($residentId) as $c) if ((int) $c['userId'] === $relativeId) $contact = $c;
                if (!$contact) throw ApiError::badRequest('This person is not linked to this resident.', [['field' => 'relativeUserId', 'message' => 'Choose one of the relatives listed.']]);
                $contactName = $contact['fullName'];
                $phone = $phone ?: $contact['phone'];
                if (!$phone) throw ApiError::badRequest('This relative has no phone number on file.', [['field' => 'phone', 'message' => 'Enter the number you called.']]);
            }
            $id = CallModel::create(['residentId' => $residentId, 'relativeUserId' => $relativeId, 'contactName' => $contactName, 'phone' => $phone,
                'reason' => $d['reason'], 'outcome' => $d['outcome'], 'note' => $d['note'] ?? null, 'calledBy' => (int) $actor['id']]);
            // Ids and the outcome only: the note may hold health details.
            Audit::record((int) $actor['id'], 'family_call.create', 'resident', $residentId,
                after: ['callId' => $id, 'reason' => $d['reason'], 'outcome' => $d['outcome']], ip: $ip);
            return CallModel::findById($id);
        });
    }
}
