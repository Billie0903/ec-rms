<?php
declare(strict_types=1);

namespace App;

/**
 * A small validation library that follows the rules (and messages) of the Node
 * app's zod schemas. A schema parses input into clean values or collects issues
 * as [{ field, message }].
 *
 *   $schema = V::obj(['name' => V::str()->trim()->min(2, 'Too short.')]);
 *   $clean = V::parse($schema, $input); // throws ApiError 400 with field details
 *
 * A key that is missing from the input stays missing from the output (like
 * undefined in JavaScript), unless the field has a default.
 */
final class V
{
    /** Marks a missing value (JavaScript's undefined). */
    public static object $UNDEF;

    public static function str(): VStr { return new VStr(); }
    public static function num(bool $coerce = false): VNum { return new VNum($coerce); }
    /** z.coerce.number(): '' becomes 0, 'abc' fails. */
    public static function cnum(): VNum { return new VNum(true); }
    public static function bool(): VBool { return new VBool(); }
    public static function enum(array $values, ?string $message = null): VEnum { return new VEnum($values, $message); }
    public static function literal(mixed $value, ?string $message = null): VLiteral { return new VLiteral($value, $message); }
    public static function arr(Schema $item): VArr { return new VArr($item); }
    public static function obj(array $fields): VObj { return new VObj($fields); }
    public static function union(Schema ...$options): VUnion { return new VUnion($options); }
    public static function any(): VAny { return new VAny(); }

    /** YYYY-MM-DD that is a real calendar date. */
    public static function isoDate(): VStr
    {
        return self::str()->regex('/^\d{4}-\d{2}-\d{2}$/', 'Use the format YYYY-MM-DD.')
            ->refine(fn (string $s) => self::jsDateParses($s), 'Not a valid date.');
    }

    /** Date.parse('2026-02-30') is a number in JavaScript (it rolls over), so only month 1-12 / day 1-31 are checked. */
    public static function jsDateParses(string $s): bool
    {
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $s, $m)) return false;
        return (int) $m[2] >= 1 && (int) $m[2] <= 12 && (int) $m[3] >= 1 && (int) $m[3] <= 31;
    }

    /** Optional text: trims, '' becomes null. */
    public static function optionalText(int $max): Schema
    {
        return self::str()->trim()->max($max, "Must be at most {$max} characters.")->nullable()->optional()
            ->preprocess(fn ($v) => is_string($v) && trim($v) === '' ? null : $v);
    }

    /** Positive id from a URL. */
    public static function idParam(string $message = 'Invalid id.'): VObj
    {
        return self::obj(['id' => self::cnum()->int()->positive($message)]);
    }

    public static function fatalSince(array $issues, int $from): bool
    {
        for ($i = $from, $n = count($issues); $i < $n; $i++) if (!empty($issues[$i][2])) return true;
        return false;
    }

    /** zod 4 union: one option failed softly -> its issues; otherwise 'Invalid input'. */
    public static function unionIssues(array $failed, array $path, array &$issues): void
    {
        $soft = array_values(array_filter($failed, fn ($f) => !self::fatalSince($f, 0)));
        if (count($soft) === 1) { array_push($issues, ...$soft[0]); return; }
        $issues[] = [$path, 'Invalid input', true];
    }

    /** Parse or throw ApiError 400 'Some fields are invalid.' with the issues as details. */
    public static function parse(Schema $schema, mixed $input): mixed
    {
        $issues = [];
        $out = $schema->run($input, [], $issues);
        if ($issues) {
            throw ApiError::badRequest('Some fields are invalid.', array_map(
                fn ($i) => ['field' => implode('.', $i[0]), 'message' => $i[1]], $issues));
        }
        return $out;
    }

    /** Route step: validate parts of the request into $req->valid, like validate() in the Node app. */
    public static function step(array $schemas): \Closure
    {
        return function (Request $req) use ($schemas): void {
            foreach (['params', 'query', 'body'] as $part) {
                if (isset($schemas[$part])) $req->valid[$part] = self::parse($schemas[$part], $req->$part ?? []);
            }
        };
    }

    public static function typeName(mixed $v): string
    {
        return match (true) {
            $v === self::$UNDEF => 'undefined',
            $v === null => 'null',
            is_bool($v) => 'boolean',
            is_int($v), is_float($v) => 'number',
            is_string($v) => 'string',
            is_array($v) && array_is_list($v) => 'array',
            default => 'object',
        };
    }
}
V::$UNDEF = new \stdClass();

/** Base schema: nullable, optional, default, preprocess, transform and refine work on every type. */
abstract class Schema
{
    protected bool $nullable = false;
    protected bool $optional = false;
    protected bool $hasDefault = false;
    protected mixed $default = null;
    /** @var callable[] */
    protected array $pre = [];
    /** @var array<int, array{0: string, 1: callable, 2?: mixed, 3?: mixed}> */
    protected array $post = [];
    protected ?Schema $orElse = null;

    abstract protected function check(mixed $v, array $path, array &$issues): mixed;

    public function nullable(): static { $c = clone $this; $c->nullable = true; return $c; }
    public function optional(): static { $c = clone $this; $c->optional = true; return $c; }
    public function default(mixed $value): static { $c = clone $this; $c->hasDefault = true; $c->default = $value; return $c; }
    public function preprocess(callable $fn): static { $c = clone $this; array_unshift($c->pre, $fn); return $c; }
    public function transform(callable $fn): static { $c = clone $this; $c->post[] = ['transform', $fn]; return $c; }
    /** fn($value) => bool. $path is relative to this schema (for object-level checks). */
    public function refine(callable $fn, string $message, array $path = []): static { $c = clone $this; $c->post[] = ['refine', $fn, $message, $path]; return $c; }
    /** fn($value, callable $addIssue(array $path, string $message)). */
    public function superRefine(callable $fn): static { $c = clone $this; $c->post[] = ['super', $fn]; return $c; }
    /** a.or(b): try this schema, else the other. */
    public function or(Schema $other): static { $c = clone $this; $c->orElse = $other; return $c; }
    public function isOptional(): bool { return $this->optional || $this->hasDefault; }

    public function run(mixed $v, array $path, array &$issues): mixed
    {
        foreach ($this->pre as $fn) $v = $fn($v); // a missing value arrives as V::$UNDEF
        if ($this->orElse) {
            $mine = [];
            $out = $this->runOwn($v, $path, $mine);
            if (!$mine) return $out;
            $theirs = [];
            $out = $this->orElse->run($v, $path, $theirs);
            if (!$theirs) return $out;
            V::unionIssues([$mine, $theirs], $path, $issues);
            return $out;
        }
        return $this->runOwn($v, $path, $issues);
    }

    private function runOwn(mixed $v, array $path, array &$issues): mixed
    {
        if ($v === V::$UNDEF) {
            if ($this->hasDefault) return $this->default;
            if ($this->optional) return V::$UNDEF;
        }
        if ($v === null && $this->nullable) return null;
        // Like zod 4: a type error stops the checks that follow; a failed min/max/regex
        // or refinement does not, so object-level refinements still report.
        $before = count($issues);
        $out = $this->check($v, $path, $issues);
        if (V::fatalSince($issues, $before)) return $out;
        foreach ($this->post as $step) {
            if ($step[0] === 'transform') {
                if (count($issues) > $before) return $out;
                $out = $step[1]($out, function (string $message, bool $fatal = true) use (&$issues, $path) { $issues[] = [$path, $message, $fatal]; });
                if (V::fatalSince($issues, $before)) return $out;
            } elseif ($step[0] === 'refine') {
                if (!$step[1]($out)) { $issues[] = [array_merge($path, $step[3]), $step[2]]; }
            } else {
                $step[1]($out, function (array $p, string $message) use (&$issues, $path) { $issues[] = [array_merge($path, $p), $message]; });
            }
        }
        return $out;
    }
}

final class VAny extends Schema
{
    protected function check(mixed $v, array $path, array &$issues): mixed { return $v; }
}

final class VStr extends Schema
{
    private array $ops = [];

    private ?string $typeMsg = null;
    public function typeError(string $m): static { $c = clone $this; $c->typeMsg = $m; return $c; }
    public function trim(): static { $c = clone $this; $c->ops[] = ['trim']; return $c; }
    public function toLowerCase(): static { $c = clone $this; $c->ops[] = ['lower']; return $c; }
    public function toUpperCase(): static { $c = clone $this; $c->ops[] = ['upper']; return $c; }
    public function min(int $n, ?string $m = null): static { $c = clone $this; $c->ops[] = ['min', $n, $m ?? "Too small: expected string to have >={$n} characters"]; return $c; }
    public function max(int $n, ?string $m = null): static { $c = clone $this; $c->ops[] = ['max', $n, $m ?? "Too big: expected string to have <={$n} characters"]; return $c; }
    public function regex(string $re, ?string $m = null): static { $c = clone $this; $c->ops[] = ['regex', $re, $m ?? 'Invalid string: must match pattern']; return $c; }
    public function email(string $m = 'Invalid email address'): static
    {
        return $this->regex("/^(?!\\.)(?!.*\\.\\.)([A-Za-z0-9_'+\\-\\.]*)[A-Za-z0-9_+\\-]@([A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$/", $m);
    }

    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        if (!is_string($v)) { $issues[] = [$path, $this->typeMsg ?? 'Invalid input: expected string, received ' . V::typeName($v), true]; return $v; }
        foreach ($this->ops as $op) {
            switch ($op[0]) {
                case 'trim': $v = preg_replace('/^[\s\x{FEFF}\x{A0}]+|[\s\x{FEFF}\x{A0}]+$/u', '', $v); break;
                case 'lower': $v = mb_strtolower($v); break;
                case 'upper': $v = mb_strtoupper($v); break;
                // JavaScript counts UTF-16 units; Vietnamese letters are one unit each, like mb_strlen.
                case 'min': if (self::len($v) < $op[1]) $issues[] = [$path, $op[2]]; break;
                case 'max': if (self::len($v) > $op[1]) $issues[] = [$path, $op[2]]; break;
                case 'regex': if (!preg_match($op[1], $v)) $issues[] = [$path, $op[2]]; break;
            }
        }
        return $v;
    }

    public static function len(string $s): int
    {
        return intdiv(strlen(mb_convert_encoding($s, 'UTF-16LE', 'UTF-8')), 2);
    }
}

final class VNum extends Schema
{
    private array $ops = [];

    private ?string $typeMsg = null;

    public function __construct(private bool $coerce) {}

    /** Message when the value is not a number at all. */
    public function typeError(string $m): static { $c = clone $this; $c->typeMsg = $m; return $c; }
    public function int(): static { $c = clone $this; $c->ops[] = ['int']; return $c; }
    public function positive(?string $m = null): static { $c = clone $this; $c->ops[] = ['gt', 0, $m ?? 'Too small: expected number to be >0']; return $c; }
    public function min(int|float $n, ?string $m = null): static { $c = clone $this; $c->ops[] = ['min', $n, $m ?? "Too small: expected number to be >={$n}"]; return $c; }
    public function max(int|float $n, ?string $m = null): static { $c = clone $this; $c->ops[] = ['max', $n, $m ?? "Too big: expected number to be <={$n}"]; return $c; }

    /** JavaScript's Number(value). */
    public static function jsNumber(mixed $v): float|int
    {
        if ($v === V::$UNDEF) return NAN;
        if ($v === null || $v === false) return 0;
        if ($v === true) return 1;
        if (is_int($v) || is_float($v)) return $v;
        if (is_string($v)) {
            $t = trim($v);
            if ($t === '') return 0;
            if (preg_match('/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i', $t)) return $t + 0;
            if (preg_match('/^0x[0-9a-f]+$/i', $t)) return hexdec($t);
            return NAN;
        }
        if (is_array($v) && count($v) === 0) return 0;
        return NAN;
    }

    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        if ($this->coerce) $v = self::jsNumber($v);
        if (!is_int($v) && !is_float($v)) { $issues[] = [$path, $this->typeMsg ?? 'Invalid input: expected number, received ' . V::typeName($v), true]; return $v; }
        if (is_float($v) && (is_nan($v) || is_infinite($v))) { $issues[] = [$path, $this->typeMsg ?? 'Invalid input: expected number, received NaN', true]; return $v; }
        if (is_float($v) && floor($v) == $v && abs($v) < PHP_INT_MAX) $v = (int) $v;
        foreach ($this->ops as $op) {
            $bad = match ($op[0]) {
                'int' => !is_int($v),
                'gt' => !($v > $op[1]),
                'min' => $v < $op[1],
                'max' => $v > $op[1],
            };
            if ($bad) { if ($op[0] === 'int') { $issues[] = [$path, 'Invalid input: expected int, received number', true]; break; } $issues[] = [$path, $op[2]]; }
        }
        return $v;
    }
}

final class VBool extends Schema
{
    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        if (!is_bool($v)) $issues[] = [$path, 'Invalid input: expected boolean, received ' . V::typeName($v), true];
        return $v;
    }
}

final class VEnum extends Schema
{
    public function __construct(private array $values, private ?string $message) {}

    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        if (!in_array($v, $this->values, true)) {
            $issues[] = [$path, $this->message ?? 'Invalid option: expected one of ' . implode('|', array_map(fn ($x) => json_encode($x), $this->values)), true];
        }
        return $v;
    }
}

final class VLiteral extends Schema
{
    public function __construct(private mixed $value, private ?string $message) {}

    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        if ($v !== $this->value) $issues[] = [$path, $this->message ?? 'Invalid input: expected ' . json_encode($this->value), true];
        return $v;
    }
}

final class VArr extends Schema
{
    private array $ops = [];

    public function __construct(private Schema $item) {}

    public function min(int $n, ?string $m = null): static { $c = clone $this; $c->ops[] = ['min', $n, $m ?? "Too small: expected array to have >={$n} items"]; return $c; }
    public function max(int $n, ?string $m = null): static { $c = clone $this; $c->ops[] = ['max', $n, $m ?? "Too big: expected array to have <={$n} items"]; return $c; }

    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        if (!is_array($v) || !array_is_list($v)) { $issues[] = [$path, 'Invalid input: expected array, received ' . V::typeName($v), true]; return $v; }
        $out = [];
        foreach ($v as $i => $item) $out[] = $this->item->run($item, [...$path, $i], $issues);
        foreach ($this->ops as $op) {
            if ($op[0] === 'min' && count($v) < $op[1]) $issues[] = [$path, $op[2]];
            if ($op[0] === 'max' && count($v) > $op[1]) $issues[] = [$path, $op[2]];
        }
        return $out;
    }
}

final class VUnion extends Schema
{
    public function __construct(private array $options) {}

    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        $failed = [];
        foreach ($this->options as $o) {
            $mine = [];
            $out = $o->run($v, $path, $mine);
            if (!$mine) return $out;
            $failed[] = $mine;
        }
        V::unionIssues($failed, $path, $issues);
        return $v;
    }
}

final class VObj extends Schema
{
    public function __construct(private array $fields) {}

    public function fields(): array { return $this->fields; }
    /** Every field optional (zod .partial()). */
    public function partial(): static
    {
        $c = clone $this;
        $c->fields = array_map(fn (Schema $s) => $s->optional(), $this->fields);
        $c->post = [];
        return $c;
    }
    public function extend(array $more): static { $c = clone $this; $c->fields = [...$this->fields, ...$more]; $c->post = []; return $c; }

    protected function check(mixed $v, array $path, array &$issues): mixed
    {
        if ($v === V::$UNDEF || $v === null || !is_array($v) || (array_is_list($v) && $v !== [])) {
            $issues[] = [$path, 'Invalid input: expected object, received ' . V::typeName($v), true];
            return $v;
        }
        $out = [];
        foreach ($this->fields as $key => $schema) {
            $value = $schema->run(array_key_exists($key, $v) ? $v[$key] : V::$UNDEF, [...$path, $key], $issues);
            if ($value !== V::$UNDEF) $out[$key] = $value;
        }
        return $out;
    }
}
