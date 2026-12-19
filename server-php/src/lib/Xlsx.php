<?php
declare(strict_types=1);

namespace App;

/**
 * Small .xlsx writer and reader (Excel 2007+ files), no extension needed besides zlib and SimpleXML.
 *
 * Writing: Xlsx::build([['name' => 'Thuốc', 'columns' => [['header' => 'Tên', 'width' => 30, 'type' => 'text'], ...],
 *                         'rows' => [['Paracetamol', ...], ...]], ...])
 *   column types: text (default), number, date ('YYYY-MM-DD'), datetime ('YYYY-MM-DD HH:MM:SS'), wrap (long text);
 *   'list' => ['Nam', 'Nữ'] adds a drop-down to that column; 'header' => false on a sheet for plain text pages.
 *
 * Reading: Xlsx::read($bytes) => [['name' => 'Sheet1', 'rows' => [[cell, ...], ...]], ...]
 *   cells are strings (dates as 'YYYY-MM-DD', date-times as 'YYYY-MM-DD HH:MM'), numbers as int/float, empty as null.
 */
final class Xlsx
{
    public const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    private const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    private const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    private const STYLE = ['text' => 0, 'header' => 1, 'date' => 2, 'datetime' => 3, 'wrap' => 4, 'title' => 5, 'number' => 0];

    // ---------- Writing ----------

    public static function build(array $sheets): string
    {
        $files = [
            '[Content_Types].xml' => self::contentTypes(count($sheets)),
            '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                . '</Relationships>',
            'xl/workbook.xml' => self::workbook($sheets),
            'xl/_rels/workbook.xml.rels' => self::workbookRels(count($sheets)),
            'xl/styles.xml' => self::styles(),
        ];
        foreach (array_values($sheets) as $i => $sheet) $files['xl/worksheets/sheet' . ($i + 1) . '.xml'] = self::sheet($sheet);
        return Zip::create($files);
    }

    private static function contentTypes(int $n): string
    {
        $x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            . '<Default Extension="xml" ContentType="application/xml"/>'
            . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
        for ($i = 1; $i <= $n; $i++) {
            $x .= "<Override PartName=\"/xl/worksheets/sheet{$i}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>";
        }
        return $x . '</Types>';
    }

    private static function workbook(array $sheets): string
    {
        $x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="' . self::NS . '" xmlns:r="' . self::NS_R . '"><sheets>';
        foreach (array_values($sheets) as $i => $s) {
            $name = mb_substr(str_replace(['\\', '/', '?', '*', '[', ']', ':'], ' ', $s['name']), 0, 31);
            $x .= '<sheet name="' . self::esc($name) . '" sheetId="' . ($i + 1) . '" r:id="rId' . ($i + 1) . '"/>';
        }
        return $x . '</sheets></workbook>';
    }

    private static function workbookRels(int $n): string
    {
        $x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
        for ($i = 1; $i <= $n; $i++) {
            $x .= "<Relationship Id=\"rId{$i}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet{$i}.xml\"/>";
        }
        $x .= '<Relationship Id="rId' . ($n + 1) . '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
        return $x . '</Relationships>';
    }

    /** 0 normal, 1 header (bold, green fill), 2 date, 3 date-time, 4 wrapped text, 5 bold title, 6 text format (@). */
    private static function styles(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' . self::NS . '">'
            . '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy hh:mm"/></numFmts>'
            . '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF1F4D36"/><name val="Calibri"/></font>'
            . '<font><b/><sz val="13"/><name val="Calibri"/></font></fonts>'
            . '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            . '<fill><patternFill patternType="solid"><fgColor rgb="FFE4F1EA"/><bgColor indexed="64"/></patternFill></fill></fills>'
            . '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            . '<cellXfs count="7">'
            . '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            . '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
            . '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
            . '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
            . '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
            . '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
            . '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
            . '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    }

    private static function sheet(array $s): string
    {
        $cols = $s['columns'];
        $header = $s['header'] ?? true;
        $x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="' . self::NS . '" xmlns:r="' . self::NS_R . '">';
        if ($header) {
            $x .= '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
        }
        $x .= '<cols>';
        // 'format' => 'text' keeps what people type as typed (05/03/1940 stays a day/month date, 001 keeps its zeros).
        foreach ($cols as $i => $c) {
            $x .= '<col min="' . ($i + 1) . '" max="' . ($i + 1) . '" width="' . ($c['width'] ?? 16) . '" customWidth="1"'
                . (($c['format'] ?? null) === 'text' ? ' style="6"' : '') . '/>';
        }
        $x .= '</cols><sheetData>';
        $r = 1;
        if ($header) {
            $x .= '<row r="1">';
            foreach ($cols as $i => $c) $x .= self::cell($i, 1, $c['header'], 'header');
            $x .= '</row>';
            $r = 2;
        }
        foreach ($s['rows'] as $row) {
            $x .= "<row r=\"{$r}\">";
            foreach (array_values($row) as $i => $v) {
                // 'titles' => [row numbers] shows those rows in bold (headings on a text page).
                $type = in_array($r, $s['titles'] ?? [], true) ? 'title' : ($cols[$i]['type'] ?? 'text');
                $x .= self::cell($i, $r, $v, $type);
            }
            $x .= '</row>';
            $r++;
        }
        $x .= '</sheetData>';
        $last = self::col(count($cols) - 1);
        if ($header && $s['rows']) $x .= '<autoFilter ref="A1:' . $last . ($r - 1) . '"/>';
        $lists = array_filter($cols, fn ($c) => !empty($c['list']));
        if ($lists) {
            $x .= '<dataValidations count="' . count($lists) . '">';
            foreach ($lists as $i => $c) {
                $ref = self::col($i) . '2:' . self::col($i) . '2000';
                $x .= '<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Giá trị không hợp lệ" error="Chọn một giá trị trong danh sách."'
                    . ' sqref="' . $ref . '"><formula1>"' . self::esc(implode(',', $c['list'])) . '"</formula1></dataValidation>';
            }
            $x .= '</dataValidations>';
        }
        return $x . '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>';
    }

    private static function cell(int $i, int $r, mixed $v, string $type): string
    {
        if ($v === null || $v === '') return '';
        $ref = self::col($i) . $r;
        if (is_bool($v)) $v = $v ? 'Có' : 'Không';
        if (($type === 'date' || $type === 'datetime') && is_string($v) && ($serial = self::serial($v)) !== null) {
            return "<c r=\"{$ref}\" s=\"" . self::STYLE[str_contains($v, ':') ? 'datetime' : 'date'] . "\"><v>{$serial}</v></c>";
        }
        if (is_int($v) || is_float($v)) return "<c r=\"{$ref}\"><v>{$v}</v></c>";
        $style = self::STYLE[$type] ?? 0;
        return "<c r=\"{$ref}\" t=\"inlineStr\"" . ($style ? " s=\"{$style}\"" : '') . '><is><t xml:space="preserve">' . self::esc((string) $v) . '</t></is></c>';
    }

    /** 'YYYY-MM-DD[ HH:MM[:SS]]' => Excel serial (days since 1899-12-30). */
    private static function serial(string $v): int|float|null
    {
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/', $v, $m)) return null;
        if (!checkdate((int) $m[2], (int) $m[3], (int) $m[1])) return null;
        $days = (int) self::epoch()->diff(new \DateTimeImmutable("{$m[1]}-{$m[2]}-{$m[3]}", new \DateTimeZone('UTC')))->format('%r%a');
        if (!isset($m[4])) return $days;
        return round($days + ((int) $m[4] * 3600 + (int) $m[5] * 60 + (int) ($m[6] ?? 0)) / 86400, 10);
    }

    /** Day 0 of Excel's date numbers (1900 date system, leap-year bug included). */
    private static function epoch(): \DateTimeImmutable
    {
        return new \DateTimeImmutable('1899-12-30', new \DateTimeZone('UTC'));
    }

    public static function col(int $i): string
    {
        $s = '';
        for ($i++; $i > 0; $i = intdiv($i - 1, 26)) $s = chr(65 + ($i - 1) % 26) . $s;
        return $s;
    }

    private static function esc(string $s): string
    {
        $s = preg_replace('/[^\x{9}\x{A}\x{D}\x{20}-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u', '', $s) ?? '';
        return htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }

    // ---------- Reading ----------

    /** @return array<int, array{name: string, rows: array<int, array<int, mixed>>}> */
    public static function read(string $bytes): array
    {
        $files = Zip::read($bytes);
        $xml = fn (string $path) => isset($files[$path]) ? self::load($files[$path]) : null;
        $wb = $xml('xl/workbook.xml') ?? throw new \RuntimeException('Not an Excel workbook.');
        $rels = [];
        foreach ($xml('xl/_rels/workbook.xml.rels')?->children() ?? [] as $rel) {
            $target = (string) self::attr($rel, 'Target');
            $rels[(string) self::attr($rel, 'Id')] = str_starts_with($target, '/') ? ltrim($target, '/') : 'xl/' . $target;
        }
        $shared = [];
        if ($sst = $xml('xl/sharedStrings.xml')) {
            foreach ($sst->children(self::NS)->si as $si) $shared[] = self::text($si);
        }
        $dateStyles = self::dateStyles($xml('xl/styles.xml'));

        $out = [];
        foreach ($wb->children(self::NS)->sheets->sheet as $sheet) {
            $rid = (string) $sheet->attributes(self::NS_R)['id'];
            $doc = isset($rels[$rid]) ? $xml($rels[$rid]) : null;
            $out[] = ['name' => (string) self::attr($sheet, 'name'), 'rows' => $doc ? self::rows($doc, $shared, $dateStyles) : []];
        }
        return $out;
    }

    /** An attribute without namespace (after ->children(NS), [] would look in that namespace). */
    private static function attr(\SimpleXMLElement $el, string $name): string
    {
        return (string) ($el->attributes()[$name] ?? '');
    }

    private static function load(string $xml): \SimpleXMLElement
    {
        $doc = simplexml_load_string($xml, \SimpleXMLElement::class, LIBXML_NONET | LIBXML_COMPACT);
        if ($doc === false) throw new \RuntimeException('Broken XML in the workbook.');
        return $doc;
    }

    /** Text of a shared or inline string, rich text runs joined (phonetic hints skipped). */
    private static function text(\SimpleXMLElement $si): string
    {
        $n = $si->children(self::NS);
        if (isset($n->t)) return (string) $n->t;
        $s = '';
        foreach ($n->r as $run) $s .= (string) $run->children(self::NS)->t;
        return $s;
    }

    /** Indexes of cellXfs whose number format shows a date. */
    private static function dateStyles(?\SimpleXMLElement $styles): array
    {
        if (!$styles) return [];
        $n = $styles->children(self::NS);
        $custom = [];
        if (isset($n->numFmts)) {
            foreach ($n->numFmts->numFmt as $f) {
                $code = preg_replace('/"[^"]*"|\[[^\]]*\]|\\\\./', '', (string) self::attr($f, 'formatCode'));
                if (preg_match('/[dmy]/i', $code) && !preg_match('/^[#0.,%\s]*$/', $code)) $custom[(int) self::attr($f, 'numFmtId')] = str_contains(strtolower($code), 'h');
            }
        }
        $out = [];
        if (isset($n->cellXfs)) {
            $i = 0;
            foreach ($n->cellXfs->xf as $xf) {
                $id = (int) self::attr($xf, 'numFmtId');
                if (($id >= 14 && $id <= 17) || $id === 30 || $id === 31 || ($id >= 57 && $id <= 58)) $out[$i] = false;
                elseif ($id === 22) $out[$i] = true;
                elseif (isset($custom[$id])) $out[$i] = $custom[$id];
                $i++;
            }
        }
        return $out; // index => has time
    }

    private static function rows(\SimpleXMLElement $doc, array $shared, array $dateStyles): array
    {
        $rows = [];
        $data = $doc->children(self::NS)->sheetData;
        if (!$data) return [];
        foreach ($data->row as $row) {
            $r = (int) self::attr($row, 'r') ?: count($rows) + 1;
            if ($r > 5000) break;
            $cells = [];
            $next = 0;
            foreach ($row->children(self::NS)->c as $c) {
                $ref = (string) self::attr($c, 'r');
                $col = $ref !== '' ? self::colIndex($ref) : $next;
                $next = $col + 1;
                if ($col > 100) continue;
                $cells[$col] = self::value($c, $shared, $dateStyles);
            }
            if (!$cells) continue;
            $line = array_fill(0, max(array_keys($cells)) + 1, null);
            foreach ($cells as $k => $v) $line[$k] = $v;
            $rows[$r - 1] = $line;
        }
        if (!$rows) return [];
        $list = array_fill(0, max(array_keys($rows)) + 1, []);
        foreach ($rows as $k => $v) $list[$k] = $v;
        return $list;
    }

    private static function value(\SimpleXMLElement $c, array $shared, array $dateStyles): mixed
    {
        $t = (string) self::attr($c, 't');
        $n = $c->children(self::NS);
        $v = isset($n->v) ? (string) $n->v : null;
        switch ($t) {
            case 's': return $v === null ? null : ($shared[(int) $v] ?? null);
            case 'inlineStr': return isset($n->is) ? self::text($n->is) : null;
            case 'str': return $v;
            case 'b': return $v === '1' ? 'TRUE' : 'FALSE';
            case 'e': return null;
        }
        if ($v === null || $v === '') return null;
        if (!is_numeric($v)) return $v;
        $num = $v + 0;
        $style = (int) self::attr($c, 's');
        if (isset($dateStyles[$style])) return self::fromSerial((float) $num, $dateStyles[$style]);
        return $num;
    }

    /** Excel serial => 'YYYY-MM-DD' (or with ' HH:MM'). */
    public static function fromSerial(float $serial, bool $withTime = false): string
    {
        $days = (int) floor($serial);
        $date = self::epoch()->modify(($days >= 0 ? '+' : '') . $days . ' days')->format('Y-m-d');
        if (!$withTime) return $date;
        $mins = (int) round(($serial - $days) * 1440);
        return $date . sprintf(' %02d:%02d', intdiv($mins, 60) % 24, $mins % 60);
    }

    private static function colIndex(string $ref): int
    {
        preg_match('/^[A-Z]+/', strtoupper($ref), $m);
        $n = 0;
        foreach (str_split($m[0] ?? 'A') as $ch) $n = $n * 26 + (ord($ch) - 64);
        return $n - 1;
    }
}
