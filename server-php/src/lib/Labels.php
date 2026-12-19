<?php
declare(strict_types=1);

namespace App;

/**
 * Vietnamese words for values stored in English, for spreadsheets (same words as
 * client/src/utils/labels.js). Import reads them back with Labels::value().
 */
final class Labels
{
    public const GENDER = ['male' => 'Nam', 'female' => 'Nữ', 'other' => 'Khác'];
    public const STATUS = ['active' => 'Đang ở', 'hospital' => 'Đang nằm viện', 'discharged' => 'Đã xuất viện', 'deceased' => 'Đã mất', 'archived' => 'Đã lưu trữ'];
    public const MOBILITY = ['independent' => 'Tự đi lại', 'walking_aid' => 'Cần dụng cụ hỗ trợ', 'wheelchair' => 'Xe lăn', 'bedridden' => 'Nằm tại giường'];
    public const FALL_RISK = ['low' => 'Thấp', 'medium' => 'Trung bình', 'high' => 'Cao'];
    public const ALLERGY_TYPE = ['drug' => 'Thuốc', 'food' => 'Thực phẩm', 'other' => 'Khác'];
    public const SEVERITY = ['mild' => 'Nhẹ', 'moderate' => 'Trung bình', 'severe' => 'Nặng'];
    public const ROUTE = ['oral' => 'Uống', 'injection' => 'Tiêm', 'topical' => 'Bôi ngoài da', 'inhaled' => 'Xịt / hít', 'other' => 'Khác'];
    public const DOSE_STATUS = ['given' => 'Đã cho uống', 'refused' => 'Từ chối', 'missed' => 'Bỏ lỡ'];
    public const ROOM_TYPE = ['vip' => 'VIP', 'standard' => 'Tiêu chuẩn', 'special_care' => 'Chăm sóc đặc biệt'];
    public const BED_STATUS = ['in_service' => 'Đang dùng', 'out_of_service' => 'Ngừng sử dụng'];
    public const ROLE = ['admin' => 'Quản trị viên', 'office' => 'Văn phòng', 'head_nurse' => 'Điều dưỡng trưởng', 'pharmacist' => 'Dược sĩ', 'nurse' => 'Điều dưỡng', 'relative' => 'Người thân'];

    /** Vietnamese letters without accents (no intl extension needed). */
    private const PLAIN = ['à' => 'a', 'á' => 'a', 'â' => 'a', 'ã' => 'a', 'è' => 'e', 'é' => 'e', 'ê' => 'e', 'ì' => 'i', 'í' => 'i', 'ò' => 'o', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ù' => 'u', 'ú' => 'u', 'ý' => 'y', 'ă' => 'a', 'đ' => 'd', 'ĩ' => 'i', 'ũ' => 'u', 'ơ' => 'o', 'ư' => 'u', 'ạ' => 'a', 'ả' => 'a', 'ấ' => 'a', 'ầ' => 'a', 'ẩ' => 'a', 'ẫ' => 'a', 'ậ' => 'a', 'ắ' => 'a', 'ằ' => 'a', 'ẳ' => 'a', 'ẵ' => 'a', 'ặ' => 'a', 'ẹ' => 'e', 'ẻ' => 'e', 'ẽ' => 'e', 'ế' => 'e', 'ề' => 'e', 'ể' => 'e', 'ễ' => 'e', 'ệ' => 'e', 'ỉ' => 'i', 'ị' => 'i', 'ọ' => 'o', 'ỏ' => 'o', 'ố' => 'o', 'ồ' => 'o', 'ổ' => 'o', 'ỗ' => 'o', 'ộ' => 'o', 'ớ' => 'o', 'ờ' => 'o', 'ở' => 'o', 'ỡ' => 'o', 'ợ' => 'o', 'ụ' => 'u', 'ủ' => 'u', 'ứ' => 'u', 'ừ' => 'u', 'ử' => 'u', 'ữ' => 'u', 'ự' => 'u', 'ỳ' => 'y', 'ỵ' => 'y', 'ỷ' => 'y', 'ỹ' => 'y'];

    public static function of(array $map, ?string $value): ?string
    {
        return $value === null ? null : ($map[$value] ?? $value);
    }

    /**
     * Stored value for what someone typed: the Vietnamese word or the English value,
     * ignoring case, accents and extra spaces ("nu", "Nữ" and "female" all give 'female').
     * Null when nothing matches.
     */
    public static function value(array $map, mixed $typed): ?string
    {
        $key = self::fold((string) $typed);
        if ($key === '') return null;
        foreach ($map as $value => $label) {
            if (self::fold($label) === $key || self::fold((string) $value) === $key) return (string) $value;
        }
        return null;
    }

    /** Lower case, no Vietnamese accents, single spaces: for forgiving matches. */
    public static function fold(string $s): string
    {
        $s = strtr(mb_strtolower(trim($s), 'UTF-8'), self::PLAIN);
        // Text typed with combining accents (NFD): drop the marks.
        $s = preg_replace('/[\x{0300}-\x{036F}]+/u', '', $s) ?? $s;
        return preg_replace('/\s+/u', ' ', $s) ?? $s;
    }
}
