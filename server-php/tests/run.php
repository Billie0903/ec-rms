<?php
// Unit checks for the small framework pieces (no database needed):  php server-php/tests/run.php
// The full API is checked against the Node app with tests/parity/parity.py.
declare(strict_types=1);

putenv('JWT_SECRET=unit-test-secret-0123456789abcdefghij');
putenv('DB_NAME=unused');
require __DIR__ . '/../src/bootstrap.php';

use App\ApiError;
use App\Util;
use App\V;

$failed = 0;
$count = 0;
function check(string $name, bool $ok): void
{
    global $failed, $count;
    $count++;
    if (!$ok) { $failed++; echo "FAIL  {$name}\n"; }
}
function issues(\App\Schema $s, mixed $input): array
{
    try { V::parse($s, $input); return []; } catch (ApiError $e) { return $e->details ?? []; }
}

// Phone numbers and sign-in identifiers
check('phone +84', Util::normalizePhone('+84 912 345 678') === '0912345678');
check('phone dots', Util::normalizePhone('0912.345.678') === '0912345678');
check('phone bad', Util::normalizePhone('12345') === null);
check('identifier email', Util::parseIdentifier(' Admin@Ecrms.Test ') === ['email' => 'admin@ecrms.test']);
check('identifier phone', Util::parseIdentifier('0901 000 001') === ['phone' => '0901000001']);

// Validation behaves like zod 4
$s = V::obj(['a' => V::str()->min(3), 'n' => V::num()->int()])->refine(fn () => false, 'REF', ['x']);
check('refine runs after a soft issue', count(issues($s, ['a' => 'x', 'n' => 1])) === 2);
check('refine skipped after a type error', count(issues($s, ['a' => 'xxx', 'n' => 'no'])) === 1);
check('int is a type error', issues($s, ['a' => 'xxx', 'n' => 1.5])[0]['message'] === 'Invalid input: expected int, received number');
$u = V::str()->regex('/^\d+$/', 'R')->or(V::literal('')->transform(fn () => null));
check('or: soft branch reported', issues($u, 'ab')[0]['message'] === 'R');
check('or: both fatal', issues($u, 5)[0]['message'] === 'Invalid input');
check('or: empty string to null', V::parse($u, '') === null);
check('optionalText blank to null', V::parse(V::obj(['t' => V::optionalText(5)]), ['t' => '  ']) === ['t' => null]);
check('missing optional key stays missing', V::parse(V::obj(['t' => V::optionalText(5)]), []) === []);
check('string length counts UTF-16 units like JS', count(issues(V::str()->max(2), '😀')) === 0 && count(issues(V::str()->max(1), '😀')) === 1);
check('coerced number from query', V::parse(V::obj(['p' => V::cnum()->int()->min(1)->default(1)]), ['p' => '3']) === ['p' => 3]);

// Session tokens
$t = \App\Auth::encode(['sub' => 5, 'role' => 'nurse', 'iat' => time(), 'exp' => time() + 60]);
check('jwt round trip', (\App\Auth::decode($t)['sub'] ?? null) === 5);
check('jwt tampered', \App\Auth::decode($t . 'x') === null);
check('jwt expired', \App\Auth::decode(\App\Auth::encode(['sub' => 5, 'role' => 'nurse', 'iat' => time() - 100, 'exp' => time() - 10])) === null);

// Permissions table
check('nurse cannot manage users', !\App\Permissions::can('nurse', 'users.manage'));
check('admin can archive', \App\Permissions::can('admin', 'residents.archive'));
check('relative reads family view', \App\Permissions::can('relative', 'family.read'));

check('pharmacist sees everyone\'s work log', \App\Permissions::can('pharmacist', 'carelog.read_all'));
check('nurse sees only own work log', !\App\Permissions::can('nurse', 'carelog.read_all') && \App\Permissions::can('nurse', 'carelog.read_own'));
check('office cannot export', !\App\Permissions::can('office', 'data.export'));

// Spreadsheets: what we write we can read back (text, numbers, dates, date-times, accents)
$book = \App\Xlsx::read(\App\Xlsx::build([['name' => 'Thuốc', 'columns' => [['header' => 'Tên'], ['header' => 'Ngày', 'type' => 'date'], ['header' => 'Lúc', 'type' => 'datetime'], ['header' => 'Số', 'type' => 'number']],
    'rows' => [['Nguyễn Văn Ấn <&>', '1940-03-05', '2026-12-19 08:30:00', 36.5]]]]));
check('xlsx sheet name', $book[0]['name'] === 'Thuốc');
check('xlsx round trip', $book[0]['rows'][1] === ['Nguyễn Văn Ấn <&>', '1940-03-05', '2026-12-19 08:30', 36.5]);
check('zip rejects junk', (function () { try { \App\Zip::read('not a zip'); return false; } catch (\RuntimeException) { return true; } })());
check('labels ignore accents and case', \App\Labels::value(\App\Labels::GENDER, ' NU ') === 'female' && \App\Labels::value(\App\Labels::MOBILITY, 'xe lăn') === 'wheelchair');
check('labels unknown', \App\Labels::value(\App\Labels::FALL_RISK, 'rất cao') === null);

echo ($failed ? "{$failed} of {$count} checks failed\n" : "All {$count} checks passed\n");
exit($failed ? 1 : 0);
