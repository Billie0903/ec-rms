<?php
declare(strict_types=1);

namespace App\Routes;

use App\ApiError;
use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\Calls;
use App\Services\Images;
use App\Services\Notifications;
use App\Services\Photos;
use App\Services\Summaries;
use App\V;
use App\Validators\FamilyRules as R;

/** Photos and files, weekly summaries, family notifications and calls. */
final class FamilyRoutes
{
    /** Private images: the browser may cache them, shared caches (proxies) may not. */
    private static function image(string $path): Res
    {
        if (!is_file($path)) throw ApiError::notFound('Photo file is missing.');
        return Res::file($path, 'image/jpeg', ['Cache-Control' => 'private, max-age=3600']);
    }

    public static function register(Router $r): void
    {
        $auth = [Auth::class, 'authenticate'];
        $can = [Auth::class, 'can'];
        $id = V::idParam();
        $pid = fn (Request $q) => $q->valid['params']['id'];
        $file = fn (Request $q) => Images::uploadedFile($q);

        // Account photos: everyone their own; an Admin for others.
        $r->add('PUT', '/auth/me/photo', $auth, fn (Request $q) => Res::ok(['user' => Photos::setUserPhoto((int) $q->user['id'], $file($q), $q->user, $q->ip)]));
        $r->add('DELETE', '/auth/me/photo', $auth, fn (Request $q) => Res::ok(['user' => Photos::removeUserPhoto((int) $q->user['id'], $q->user, $q->ip)]));
        $r->add('PUT', '/users/:id/photo', $auth, $can('users.manage'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Photos::setUserPhoto($pid($q), $file($q), $q->user, $q->ip)));
        $r->add('DELETE', '/users/:id/photo', $auth, $can('users.manage'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Photos::removeUserPhoto($pid($q), $q->user, $q->ip)));

        // Resident profile photo and photo updates (staff). Uploads are multipart/form-data with the file in "photo".
        $r->add('PUT', '/residents/:id/photo', $auth, $can('photos.write'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Photos::setProfilePhoto($pid($q), $file($q), $q->user, $q->ip)));
        $r->add('DELETE', '/residents/:id/photo', $auth, $can('photos.write'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Photos::removeProfilePhoto($pid($q), $q->user, $q->ip)));
        $r->add('GET', '/residents/:id/photo-updates', $auth, $can('photos.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Photos::listUpdates($pid($q))));
        $r->add('POST', '/residents/:id/photo-updates', $auth, $can('photos.write'), V::step(['params' => $id]), function (Request $q) use ($pid, $file) {
            $tmp = $file($q);
            $body = V::parse(R::caption(), $q->body);
            return Res::created(Photos::createUpdate($pid($q), $tmp, $body['caption'] ?? null, $q->user, $q->ip));
        });
        $r->add('PATCH', '/photo-updates/:id', $auth, $can('photos.write'), V::step(['params' => $id, 'body' => R::caption()]),
            fn (Request $q) => Res::ok(Photos::updateCaption($pid($q), $q->valid['body']['caption'] ?? null, $q->user, $q->ip)));
        $r->add('DELETE', '/photo-updates/:id', $auth, $can('photos.write'), V::step(['params' => $id]),
            function (Request $q) use ($pid) { Photos::removeUpdate($pid($q), $q->user, $q->ip); return Res::noContent(); });

        // The only way to get an image. Staff see all; a relative needs an active link (profile photo)
        // or full access + photo consent (photo updates).
        $r->add('GET', '/files/residents/:id/photo', $auth, V::step(['params' => $id]), fn (Request $q) => self::image(Photos::residentPhotoPath($pid($q), $q->user)));
        // ?download=1 asks the browser to save the file ("Tải ảnh về"): photo updates are deleted after a week.
        $r->add('GET', '/files/photo-updates/:id', $auth, V::step(['params' => $id]), function (Request $q) use ($pid) {
            $res = self::image(Photos::photoUpdatePath($pid($q), $q->user));
            if (($q->query['download'] ?? '') === '1') $res->headers['Content-Disposition'] = 'attachment; filename="' . Photos::downloadName($pid($q)) . '"';
            return $res;
        });
        $r->add('GET', '/files/users/:id/photo', $auth, V::step(['params' => $id]), fn (Request $q) => self::image(Photos::userPhotoPath($pid($q), $q->user)));

        // Weekly summaries.
        $sid = R::summaryId();
        $r->add('GET', '/residents/:id/summaries', $auth, $can('summaries.read'), V::step(['params' => $sid]),
            fn (Request $q) => Res::ok(Summaries::listForResident($pid($q))));
        $r->add('POST', '/residents/:id/summaries', $auth, $can('summaries.write'), V::step(['params' => $sid, 'body' => R::createSummary()]),
            fn (Request $q) => Res::created(Summaries::create($pid($q), (int) $q->user['id'], $q->valid['body'], $q->ip)));
        $r->add('PUT', '/summaries/:id', $auth, $can('summaries.write'), V::step(['params' => $sid, 'body' => R::updateSummary()]),
            fn (Request $q) => Res::ok(Summaries::update($pid($q), (int) $q->user['id'], $q->valid['body'], $q->ip)));

        // Keeping the family informed about one resident.
        $r->add('GET', '/residents/:id/notifications', $auth, $can('calls.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Notifications::listForResident($pid($q))));
        $r->add('POST', '/residents/:id/notifications', $auth, $can('family.notify'), V::step(['params' => $id, 'body' => R::sendNotification()]),
            fn (Request $q) => Res::created(Notifications::send($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('GET', '/residents/:id/calls', $auth, $can('calls.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Calls::overview($pid($q))));
        $r->add('POST', '/residents/:id/calls', $auth, $can('calls.log'), V::step(['params' => $id, 'body' => R::logCall()]),
            fn (Request $q) => Res::created(Calls::log($pid($q), $q->valid['body'], $q->user, $q->ip)));

        // Anyone signed in reads only their own notifications.
        $r->add('GET', '/notifications', $auth, V::step(['query' => R::inboxQuery()]), function (Request $q) {
            $out = Notifications::inbox($q->user, $q->valid['query']);
            return Res::ok($out['rows'], $out['meta']);
        });
        $r->add('GET', '/notifications/unread-count', $auth, fn (Request $q) => Res::ok(Notifications::unreadCount($q->user)));
        $r->add('POST', '/notifications/read-all', $auth, fn (Request $q) => Res::ok(Notifications::markAllRead($q->user)));
        $r->add('POST', '/notifications/:id/read', $auth, V::step(['params' => $id]), fn (Request $q) => Res::ok(Notifications::markRead($pid($q), $q->user)));
    }
}
