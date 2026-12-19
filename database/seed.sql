-- EC-RMS sample data (FAKE people only; never put real resident data in a demo).
-- Run after schema.sql. Every account's password is: Demo@1234
--
--   admin@ecrms.test       Admin, the locked Owner account
--   admin2@ecrms.test      Second Admin, placeholder: NOT activated, no password
--   office@ecrms.test      Office (admissions, relatives; no medical records)
--   headnurse@ecrms.test   Head nurse
--   pharmacist@ecrms.test  Pharmacist
--   nurse@ecrms.test       Nurse
--   lan.nguyen@ecrms.test  Relative (full access to Nguyễn Văn An)
--   minh.tran@ecrms.test   Relative (full access to Trần Thị Bình and Trần Văn Cường)
--   hoa.le@ecrms.test      Relative (basic access to Lê Thị Dung)
--   0987000011             Relative with a phone number only, no email (basic access to resident 6)
--   tuan.pham@ecrms.test   Relative, NOT activated yet. Activation link:
--                          http://localhost:5173/activate/demo-invite-token-for-tuan-pham-0001
--
-- Dates are relative to NOW() so the demo always looks current.

USE ec_rms;
SET NAMES utf8mb4;
-- Dates like CURDATE() follow the center's clock (Vietnam, UTC+7), as the app does.
SET time_zone = '+07:00';

-- Clear old demo data, children first, so this works with foreign key checks ON
-- (phpMyAdmin's default). DELETE instead of TRUNCATE: TRUNCATE is refused on a
-- table that other tables reference, even when it is empty.
DELETE FROM family_calls; DELETE FROM notification_recipients; DELETE FROM notifications;
DELETE FROM medication_administrations; DELETE FROM bed_assignments; DELETE FROM beds; DELETE FROM rooms; DELETE FROM settings;
DELETE FROM photo_updates; DELETE FROM audit_logs; DELETE FROM deletion_requests; DELETE FROM weekly_summaries;
DELETE FROM schedules; DELETE FROM care_notes; DELETE FROM vital_signs; DELETE FROM medications;
DELETE FROM health_conditions; DELETE FROM allergies; DELETE FROM resident_relatives; DELETE FROM residents;
DELETE FROM account_invites; DELETE FROM users;
ALTER TABLE medication_administrations AUTO_INCREMENT = 1; ALTER TABLE bed_assignments AUTO_INCREMENT = 1; ALTER TABLE beds AUTO_INCREMENT = 1; ALTER TABLE rooms AUTO_INCREMENT = 1;
ALTER TABLE photo_updates AUTO_INCREMENT = 1; ALTER TABLE audit_logs AUTO_INCREMENT = 1; ALTER TABLE deletion_requests AUTO_INCREMENT = 1;
ALTER TABLE weekly_summaries AUTO_INCREMENT = 1; ALTER TABLE schedules AUTO_INCREMENT = 1; ALTER TABLE care_notes AUTO_INCREMENT = 1;
ALTER TABLE vital_signs AUTO_INCREMENT = 1; ALTER TABLE medications AUTO_INCREMENT = 1; ALTER TABLE health_conditions AUTO_INCREMENT = 1;
ALTER TABLE allergies AUTO_INCREMENT = 1; ALTER TABLE resident_relatives AUTO_INCREMENT = 1; ALTER TABLE residents AUTO_INCREMENT = 1;
ALTER TABLE account_invites AUTO_INCREMENT = 1; ALTER TABLE users AUTO_INCREMENT = 1;

SET @pw = '$2b$12$Q1dmVRCeccjF12HuWoDZ/uUan02GU8h7cJWJO9Ncssqa9z8ySGefe';

INSERT INTO users (id, full_name, email, phone, password_hash, role, is_owner, status) VALUES
  (1, 'Quản trị viên',   'admin@ecrms.test',      '0901000001', @pw,  'admin',      1,    'active'),
  (2, 'Đỗ Thu Hà',       'headnurse@ecrms.test',  '0901000002', @pw,  'head_nurse', NULL, 'active'),
  (3, 'Vũ Quốc Khánh',   'nurse@ecrms.test',      '0901000003', @pw,  'nurse',      NULL, 'active'),
  (4, 'Nguyễn Thị Lan',  'lan.nguyen@ecrms.test', '0912000004', @pw,  'relative',   NULL, 'active'),
  (5, 'Trần Đức Minh',   'minh.tran@ecrms.test',  '0912000005', @pw,  'relative',   NULL, 'active'),
  (6, 'Lê Thanh Hoa',    'hoa.le@ecrms.test',     '0912000006', @pw,  'relative',   NULL, 'active'),
  (7, 'Phạm Anh Tuấn',   'tuan.pham@ecrms.test',  '0912000007', NULL, 'relative',   NULL, 'invited'),
  (8, 'Ngô Minh Châu',   'pharmacist@ecrms.test', '0901000008', @pw,  'pharmacist', NULL, 'active'),
  (9, 'Bùi Thị Ngọc',    'office@ecrms.test',     '0901000009', @pw,  'office',     NULL, 'active'),
  (10, 'Quản trị viên dự phòng', 'admin2@ecrms.test', NULL,     NULL, 'admin',      NULL, 'invited'),
  (11, 'Đặng Văn Hùng',  NULL,                    '0987000011', @pw, 'relative',  NULL, 'active');

INSERT INTO account_invites (user_id, token_hash, expires_at, created_by) VALUES
  (7, SHA2('demo-invite-token-for-tuan-pham-0001', 256), NOW() + INTERVAL 30 DAY, 1);

INSERT INTO residents (id, resident_code, full_name, date_of_birth, gender, admission_date, status,
                       mobility_level, fall_risk, diet_notes, cognitive_status, primary_doctor, preferred_hospital, created_by) VALUES
  (1, 'RS-0001', 'Nguyễn Văn An',   '1940-03-12', 'male',   CURDATE() - INTERVAL 400 DAY, 'active',   'walking_aid', 'high',   'Ít muối, cháo mềm buổi tối', 'Sa sút trí tuệ nhẹ',      'BS. Phạm Hùng', 'Bệnh viện Chợ Rẫy',     1),
  (2, 'RS-0002', 'Trần Thị Bình',   '1938-07-25', 'female', CURDATE() - INTERVAL 250 DAY, 'active',   'wheelchair',  'medium', 'Tiểu đường: hạn chế đường', 'Tỉnh táo',                'BS. Lê Mai',    'Bệnh viện Nhân dân 115', 1),
  (3, 'RS-0003', 'Trần Văn Cường',  '1936-01-08', 'male',   CURDATE() - INTERVAL 250 DAY, 'hospital', 'bedridden',   'high',   'Ăn qua ống thông',           'Lú lẫn từng lúc',         'BS. Lê Mai',    'Bệnh viện Nhân dân 115', 1),
  (4, 'RS-0004', 'Lê Thị Dung',     '1945-11-30', 'female', CURDATE() - INTERVAL 120 DAY, 'active',   'independent', 'low',    NULL,                         'Tỉnh táo',                'BS. Phạm Hùng', 'Bệnh viện Chợ Rẫy',     2),
  (5, 'RS-0005', 'Hoàng Văn Em',    '1942-05-17', 'male',   CURDATE() - INTERVAL 90 DAY,  'active',   'walking_aid', 'medium', 'Không ăn hải sản',           'Tỉnh táo',                'BS. Phạm Hùng', 'Bệnh viện Chợ Rẫy',     2),
  (6, 'RS-0006', 'Phan Thị Giang',  '1939-09-02', 'female', CURDATE() - INTERVAL 60 DAY,  'active',   'independent', 'low',    'Ăn chay',                    'Suy giảm trí nhớ nhẹ',    'BS. Lê Mai',    'Bệnh viện Nhân dân 115', 2),
  (7, 'RS-0007', 'Đặng Văn Hải',    '1935-12-21', 'male',   CURDATE() - INTERVAL 30 DAY,  'active',   'wheelchair',  'high',   'Cháo xay',                   'Sa sút trí tuệ trung bình','BS. Phạm Hùng', 'Bệnh viện Chợ Rẫy',     3),
  (8, 'RS-0008', 'Bùi Thị Kim',     '1944-04-04', 'female', CURDATE() - INTERVAL 500 DAY, 'discharged','independent','low',    NULL,                         'Tỉnh táo',                'BS. Lê Mai',    'Bệnh viện Nhân dân 115', 1);

-- Rooms and beds: the 13 rooms and 40 beds of the asset inventory (BC phòng SAO MAI NỘI BÀI).
-- A201, A202 and D301 have no beds yet; D201's 3 beds are not assembled (out of service).
INSERT INTO settings (setting_key, value) VALUES ('max_rooms', '21'), ('licensed_capacity', '75'), ('bed_holds_enabled', '0'),
  ('nurse_target', '8'), ('photo_retention_days', '7');

INSERT INTO rooms (id, code, name, room_type, floor, zone, note) VALUES
  (1, 'A01', 'Phòng VIP A01', 'vip', 1, 'A', NULL),
  (2, 'A101', NULL, 'standard', 1, 'A', NULL),
  (3, 'A103', NULL, 'standard', 1, 'A', NULL),
  (4, 'A104', NULL, 'standard', 1, 'A', NULL),
  (5, 'A201', NULL, 'standard', 2, 'A', 'Chưa xác định công năng (hiện có bàn làm việc, chưa có giường)'),
  (6, 'A202', NULL, 'standard', 2, 'A', 'Chưa xác định công năng (chưa có giường)'),
  (7, 'A203', NULL, 'standard', 2, 'A', NULL),
  (8, 'A204', NULL, 'standard', 2, 'A', NULL),
  (9, 'C01', 'Phòng VIP C01', 'vip', 1, 'C', NULL),
  (10, 'C201', NULL, 'standard', 2, 'C', NULL),
  (11, 'D201', NULL, 'standard', 2, 'D', '03 bộ giường tủ chưa lắp đặt'),
  (12, 'D301', NULL, 'standard', 3, 'D', 'Chưa xác định công năng (hiện có bàn làm việc, chưa có giường)'),
  (13, 'CSĐB', 'Phòng chăm sóc đặc biệt', 'special_care', NULL, NULL, 'Chưa rõ tầng và khu: cập nhật khi có thông tin');

INSERT INTO beds (id, room_id, position, code, status, note) VALUES
  (1, 1, 1, 'A01-1', 'in_service', NULL),
  (2, 1, 2, 'A01-2', 'in_service', NULL),
  (3, 2, 1, 'A101-1', 'in_service', NULL),
  (4, 2, 2, 'A101-2', 'in_service', NULL),
  (5, 2, 3, 'A101-3', 'in_service', NULL),
  (6, 2, 4, 'A101-4', 'in_service', NULL),
  (7, 2, 5, 'A101-5', 'in_service', NULL),
  (8, 2, 6, 'A101-6', 'in_service', NULL),
  (9, 3, 1, 'A103-1', 'in_service', NULL),
  (10, 3, 2, 'A103-2', 'in_service', NULL),
  (11, 3, 3, 'A103-3', 'in_service', NULL),
  (12, 3, 4, 'A103-4', 'in_service', NULL),
  (13, 3, 5, 'A103-5', 'in_service', NULL),
  (14, 4, 1, 'A104-1', 'in_service', NULL),
  (15, 4, 2, 'A104-2', 'in_service', NULL),
  (16, 4, 3, 'A104-3', 'in_service', NULL),
  (17, 4, 4, 'A104-4', 'in_service', NULL),
  (18, 4, 5, 'A104-5', 'in_service', NULL),
  (19, 7, 1, 'A203-1', 'in_service', NULL),
  (20, 7, 2, 'A203-2', 'in_service', NULL),
  (21, 7, 3, 'A203-3', 'in_service', NULL),
  (22, 7, 4, 'A203-4', 'in_service', NULL),
  (23, 7, 5, 'A203-5', 'in_service', NULL),
  (24, 7, 6, 'A203-6', 'in_service', NULL),
  (25, 8, 1, 'A204-1', 'in_service', NULL),
  (26, 8, 2, 'A204-2', 'in_service', NULL),
  (27, 9, 1, 'C01-1', 'in_service', NULL),
  (28, 10, 1, 'C201-1', 'in_service', NULL),
  (29, 10, 2, 'C201-2', 'in_service', NULL),
  (30, 10, 3, 'C201-3', 'in_service', NULL),
  (31, 10, 4, 'C201-4', 'in_service', NULL),
  (32, 10, 5, 'C201-5', 'in_service', NULL),
  (33, 10, 6, 'C201-6', 'in_service', NULL),
  (34, 10, 7, 'C201-7', 'in_service', NULL),
  (35, 10, 8, 'C201-8', 'in_service', NULL),
  (36, 11, 1, 'D201-1', 'out_of_service', 'Chưa lắp đặt'),
  (37, 11, 2, 'D201-2', 'out_of_service', 'Chưa lắp đặt'),
  (38, 11, 3, 'D201-3', 'out_of_service', 'Chưa lắp đặt'),
  (39, 13, 1, 'CSĐB-1', 'in_service', NULL),
  (40, 13, 2, 'CSĐB-2', 'in_service', NULL);

-- Current beds. Cụ Cường is in hospital but keeps his bed; Cụ Kim was discharged, so her
-- placement has ended and A01-1 is free again. A101 is all men, A104 all women.
INSERT INTO bed_assignments (resident_id, bed_id, start_at, end_at, end_reason, created_by, ended_by) VALUES
  (1, 3,  CURDATE() - INTERVAL 370 DAY, NULL, NULL, 9, NULL),
  (2, 14, CURDATE() - INTERVAL 250 DAY, NULL, NULL, 9, NULL),
  (3, 9,  CURDATE() - INTERVAL 250 DAY, NULL, NULL, 9, NULL),
  (4, 15, CURDATE() - INTERVAL 120 DAY, NULL, NULL, 9, NULL),
  (5, 4,  CURDATE() - INTERVAL 90 DAY,  NULL, NULL, 9, NULL),
  (6, 19, CURDATE() - INTERVAL 60 DAY,  NULL, NULL, 9, NULL),
  (7, 39, CURDATE() - INTERVAL 30 DAY,  NULL, NULL, 2, NULL),
  (8, 1,  CURDATE() - INTERVAL 500 DAY, CURDATE() - INTERVAL 380 DAY, 'discharged', 9, 9),
  (1, 5,  CURDATE() - INTERVAL 400 DAY, CURDATE() - INTERVAL 370 DAY, 'moved', 9, 9);

-- Primary nurses (set by the Head nurse). Phan Thị Giang has none yet, so she shows as unassigned.
UPDATE residents SET primary_nurse_id = 3 WHERE id IN (1, 2, 4, 5);
UPDATE residents SET primary_nurse_id = 2 WHERE id IN (3, 7);

-- photo_consent: may this relative see photo updates? (Also needs access_level = 'full'.)
-- Minh sees photos of Cụ Bình (2) but not of Cụ Cường (3): no photo consent recorded for him.
INSERT INTO resident_relatives (resident_id, relative_user_id, relationship, access_level, photo_consent, is_emergency_contact, is_legal_guardian,
                                consent_recorded_at, consent_recorded_by, consent_note) VALUES
  (1, 4, 'Con gái', 'full',  TRUE,  TRUE,  TRUE,  NOW() - INTERVAL 400 DAY, 1, 'Mẫu đồng ý ký khi nhập viện, có đồng ý chụp ảnh'),
  (2, 5, 'Con trai','full',  TRUE,  TRUE,  FALSE, NOW() - INTERVAL 250 DAY, 1, 'Cụ Bình tự ký đồng ý, có đồng ý chụp ảnh'),
  (3, 5, 'Con trai','full',  FALSE, TRUE,  TRUE,  NOW() - INTERVAL 250 DAY, 1, 'Người giám hộ theo quyết định của tòa'),
  (4, 6, 'Cháu gái','basic', FALSE, FALSE, FALSE, NOW() - INTERVAL 120 DAY, 1, 'Cụ Dung đồng ý cho xem lịch và tóm tắt'),
  (5, 7, 'Con trai','full',  FALSE, TRUE,  FALSE, NOW() - INTERVAL 1 DAY,   1, 'Cụ Em tự ký đồng ý'),
  (6, 11, 'Con trai','basic', FALSE, TRUE,  FALSE, NOW() - INTERVAL 30 DAY,  1, 'Đăng nhập bằng số điện thoại, chưa có email');

INSERT INTO allergies (resident_id, allergen, type, reaction, severity) VALUES
  (1, 'Penicillin', 'drug',  'Nổi mề đay, khó thở', 'severe'),
  (2, 'Tôm, cua',   'food',  'Ngứa, nổi mẩn',       'moderate'),
  (5, 'Hải sản',    'food',  'Phát ban',            'moderate'),
  (7, 'Aspirin',    'drug',  'Đau dạ dày',          'mild');

INSERT INTO health_conditions (resident_id, name, since_date, notes) VALUES
  (1, 'Tăng huyết áp',          '2010-01-01', 'Theo dõi huyết áp mỗi sáng'),
  (1, 'Sa sút trí tuệ nhẹ',     '2022-06-01', NULL),
  (2, 'Đái tháo đường type 2',  '2005-01-01', 'Đo đường huyết trước bữa sáng'),
  (3, 'Đột quỵ (di chứng)',     '2023-03-15', 'Liệt nửa người phải'),
  (4, 'Thoái hóa khớp gối',     '2018-01-01', NULL),
  (5, 'Bệnh phổi tắc nghẽn mạn tính', '2015-01-01', 'Dùng thuốc xịt'),
  (7, 'Sa sút trí tuệ trung bình', '2020-01-01', 'Cần giám sát khi di chuyển');

INSERT INTO medications (resident_id, name, dosage, route, times_of_day, instructions, start_date, prescribed_by) VALUES
  (1, 'Amlodipine',  '5 mg',      'oral',    '["08:00"]',          'Uống sau ăn sáng',         CURDATE() - INTERVAL 400 DAY, 'BS. Phạm Hùng'),
  (1, 'Donepezil',   '5 mg',      'oral',    '["21:00"]',          'Uống trước khi ngủ',       CURDATE() - INTERVAL 300 DAY, 'BS. Phạm Hùng'),
  (2, 'Metformin',   '500 mg',    'oral',    '["07:30","19:30"]',  'Uống cùng bữa ăn',         CURDATE() - INTERVAL 250 DAY, 'BS. Lê Mai'),
  (3, 'Clopidogrel', '75 mg',     'oral',    '["08:00"]',          'Nghiền, cho qua ống thông', CURDATE() - INTERVAL 250 DAY, 'BS. Lê Mai'),
  (4, 'Glucosamine', '1500 mg',   'oral',    '["08:00"]',          NULL,                       CURDATE() - INTERVAL 100 DAY, 'BS. Phạm Hùng'),
  (5, 'Salbutamol',  '2 nhát xịt','inhaled', '["08:00","20:00"]',  'Thêm khi khó thở',         CURDATE() - INTERVAL 90 DAY,  'BS. Phạm Hùng'),
  (7, 'Memantine',   '10 mg',     'oral',    '["08:00","20:00"]',  NULL,                       CURDATE() - INTERVAL 30 DAY,  'BS. Phạm Hùng');

-- Today's doses already recorded this morning (medication ids follow the INSERT order above).
INSERT INTO medication_administrations (medication_id, scheduled_for, status, note, recorded_by, recorded_at) VALUES
  (1, CURDATE() + INTERVAL 8 HOUR,               'given',   NULL, 3, CURDATE() + INTERVAL 8 HOUR + INTERVAL 10 MINUTE),
  (3, CURDATE() + INTERVAL 450 MINUTE,           'given',   NULL, 3, CURDATE() + INTERVAL 455 MINUTE),
  (6, CURDATE() + INTERVAL 8 HOUR,               'refused', 'Cụ nói không khó thở, không muốn xịt. Đã báo điều dưỡng trưởng.', 3, CURDATE() + INTERVAL 8 HOUR + INTERVAL 5 MINUTE),
  (2, CURDATE() - INTERVAL 1 DAY + INTERVAL 21 HOUR, 'given', NULL, 2, CURDATE() - INTERVAL 1 DAY + INTERVAL 21 HOUR);


INSERT INTO vital_signs (resident_id, measured_at, bp_systolic, bp_diastolic, pulse, temperature_c, spo2, weight_kg, blood_sugar_mmol, recorded_by) VALUES
  (1, NOW() - INTERVAL 2 DAY, 142, 88, 76, 36.6, 96, 58.0, NULL, 2),
  (1, NOW() - INTERVAL 1 DAY, 138, 85, 74, 36.7, 97, NULL, NULL, 2),
  (1, NOW() - INTERVAL 3 HOUR,135, 84, 72, 36.5, 97, NULL, NULL, 2),
  (2, NOW() - INTERVAL 1 DAY, 128, 78, 80, 36.8, 95, 52.5, 7.8,  3),
  (2, NOW() - INTERVAL 2 HOUR,130, 80, 82, 36.9, 96, NULL, 6.9,  3),
  (4, NOW() - INTERVAL 1 DAY, 120, 75, 70, 36.4, 98, 61.0, NULL, 2),
  (5, NOW() - INTERVAL 1 DAY, 125, 82, 88, 37.1, 93, 66.0, NULL, 3),
  (7, NOW() - INTERVAL 5 HOUR,145, 90, 78, 36.6, 95, 55.0, NULL, 3);

INSERT INTO care_notes (resident_id, category, note, visible_to_family, author_id, created_at) VALUES
  (1, 'daily',    'Cụ ăn hết suất sáng, tham gia tập thể dục nhẹ buổi sáng. Tinh thần vui vẻ.', TRUE,  2, NOW() - INTERVAL 1 DAY),
  (1, 'incident', 'Cụ bị trượt chân nhẹ khi đi vệ sinh lúc 22:10, không chấn thương. Đã báo gia đình.', TRUE,  2, NOW() - INTERVAL 3 DAY),
  (1, 'health',   'Huyết áp sáng hơi cao, theo dõi thêm 3 ngày trước khi báo bác sĩ.', FALSE, 2, NOW() - INTERVAL 2 DAY),
  (2, 'daily',    'Cụ ngủ ngon, đường huyết ổn định. Tham gia buổi hát karaoke chiều.', TRUE,  3, NOW() - INTERVAL 1 DAY),
  (3, 'health',   'Cụ nhập viện 115 do viêm phổi, gia đình đã được thông báo.', TRUE,  3, NOW() - INTERVAL 4 DAY),
  (4, 'activity', 'Cụ hướng dẫn các cụ khác làm hoa giấy.', TRUE, 2, NOW() - INTERVAL 2 DAY),
  (5, 'health',   'SpO2 93%, cho dùng thêm 1 lần xịt, theo dõi.', FALSE, 3, NOW() - INTERVAL 1 DAY),
  (7, 'daily',    'Cụ hơi bồn chồn buổi chiều, đã cho nghe nhạc và đi dạo trong vườn.', TRUE, 3, NOW() - INTERVAL 6 HOUR);

INSERT INTO schedules (resident_id, title, type, start_at, end_at, location, notes) VALUES
  (1, 'Tái khám tim mạch',      'appointment', DATE(NOW() + INTERVAL 3 DAY) + INTERVAL 9 HOUR,  DATE(NOW() + INTERVAL 3 DAY) + INTERVAL 11 HOUR, 'Bệnh viện Chợ Rẫy', 'Nhân viên đưa đi'),
  (1, 'Tập vật lý trị liệu',    'therapy',     DATE(NOW() + INTERVAL 1 DAY) + INTERVAL 15 HOUR, DATE(NOW() + INTERVAL 1 DAY) + INTERVAL 16 HOUR, 'Phòng tập',         NULL),
  (2, 'Sinh hoạt hát karaoke',  'activity',    DATE(NOW() + INTERVAL 2 DAY) + INTERVAL 15 HOUR, DATE(NOW() + INTERVAL 2 DAY) + INTERVAL 16 HOUR, 'Sảnh chung',        NULL),
  (2, 'Gia đình đến thăm',      'visit',       DATE(NOW() + INTERVAL 4 DAY) + INTERVAL 10 HOUR, NULL,                                            'Phòng A102',        'Anh Minh'),
  (4, 'Lớp làm hoa giấy',       'activity',    DATE(NOW() + INTERVAL 1 DAY) + INTERVAL 9 HOUR,  DATE(NOW() + INTERVAL 1 DAY) + INTERVAL 10 HOUR, 'Phòng sinh hoạt',   NULL),
  (5, 'Khám hô hấp định kỳ',    'appointment', DATE(NOW() + INTERVAL 6 DAY) + INTERVAL 8 HOUR,  NULL,                                            'Bệnh viện Chợ Rẫy', NULL);

INSERT INTO weekly_summaries (resident_id, week_start, content, source, published_at, published_by) VALUES
  (1, CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY - INTERVAL 7 DAY,
      'Tuần qua cụ An ăn uống tốt, tham gia tập thể dục đều đặn. Có một lần trượt chân nhẹ, không chấn thương. Huyết áp hơi cao vào buổi sáng, nhân viên đang theo dõi. Lịch tái khám tim mạch vào tuần này.',
      'staff', NOW() - INTERVAL 2 DAY, 2),
  (4, CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY - INTERVAL 7 DAY,
      'Cụ Dung khỏe, vui vẻ và tích cực tham gia hoạt động làm hoa giấy.',
      'staff', NOW() - INTERVAL 2 DAY, 2);

-- Photo updates. The image files are in database/sample-photos/; copy them into the
-- upload folder with: cd server && npm run seed:photos
INSERT INTO photo_updates (resident_id, file_name, caption, posted_by, created_at) VALUES
  (1, 'sample-garden.jpg',  'Cụ An đi dạo trong vườn buổi sáng, trời mát nên cụ đi được hai vòng.', 2, NOW() - INTERVAL 15 DAY),
  (1, 'sample-tea.jpg',     'Giờ uống trà chiều cùng các cụ phòng A. Cụ kể chuyện ngày xưa rất vui.', 2, NOW() - INTERVAL 8 DAY),
  (1, 'sample-exercise.jpg','Buổi tập thể dục nhẹ sáng thứ Hai. Cụ tập đủ 20 phút.', 2, NOW() - INTERVAL 1 DAY),
  (2, 'sample-music.jpg',   'Cụ Bình hát một bài trong buổi sinh hoạt karaoke chiều nay.', 3, NOW() - INTERVAL 2 DAY),
  (3, 'sample-flowers.jpg', 'Hoa gia đình gửi đã được cắm trong phòng cụ Cường.', 3, NOW() - INTERVAL 20 DAY);

-- Keeping families informed. Cụ Cường (3) went to hospital two days ago: the
-- head nurse phoned his son Minh (no answer, then reached) and the app left Minh
-- a "please call the center" notification. Lan has an unread summary and new photos.
INSERT INTO family_calls (resident_id, relative_user_id, contact_name, phone, reason, outcome, note, called_by, called_at) VALUES
  (3, 5, 'Trần Đức Minh', '0912000005', 'hospital', 'no_answer', NULL, 2, NOW() - INTERVAL 2 DAY - INTERVAL 20 MINUTE),
  (3, 5, 'Trần Đức Minh', '0912000005', 'hospital', 'reached', 'Anh Minh sẽ vào Bệnh viện 115 trong buổi sáng.', 2, NOW() - INTERVAL 2 DAY),
  (1, 4, 'Nguyễn Thị Lan', '0912000004', 'routine', 'reached', 'Hẹn lịch thăm Chủ nhật.', 9, NOW() - INTERVAL 6 DAY);

INSERT INTO notifications (id, resident_id, kind, title, body, audience, created_by, created_at) VALUES
  (1, 3, 'urgent',  'Có thông tin quan trọng về cụ Trần Văn Cường', 'Vui lòng gọi trung tâm để biết thêm chi tiết.', 'all', NULL, NOW() - INTERVAL 2 DAY),
  (2, 1, 'summary', 'Có bản tóm tắt tuần mới về cụ Nguyễn Văn An', NULL, 'all', NULL, NOW() - INTERVAL 2 DAY),
  (3, 4, 'summary', 'Có bản tóm tắt tuần mới về cụ Lê Thị Dung', NULL, 'all', NULL, NOW() - INTERVAL 2 DAY),
  (4, 1, 'photos',  'Có ảnh mới của cụ Nguyễn Văn An', NULL, 'full', NULL, NOW() - INTERVAL 1 DAY),
  (5, 1, 'update',  'Lịch thăm dịp Tết', 'Trung tâm đón gia đình thăm từ 8:00 đến 17:00 hằng ngày trong dịp Tết. Gia đình đón cụ về nhà vui lòng báo trước 3 ngày.', 'all', 9, NOW() - INTERVAL 5 HOUR);

INSERT INTO notification_recipients (notification_id, user_id, read_at) VALUES
  (1, 5, NOW() - INTERVAL 2 DAY + INTERVAL 1 HOUR),
  (2, 4, NULL), (3, 6, NOW() - INTERVAL 1 DAY), (4, 4, NULL), (5, 4, NULL);

INSERT INTO deletion_requests (resident_id, requested_by, reason, status, created_at) VALUES
  (8, 2, 'Cụ Kim đã xuất viện về ở với gia đình hơn 1 năm, đề nghị lưu trữ hồ sơ.', 'pending', NOW() - INTERVAL 1 DAY);

INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, created_at) VALUES
  (1, 'resident.create', 'resident', 1, NOW() - INTERVAL 400 DAY),
  (2, 'resident.archive_request', 'resident', 8, NOW() - INTERVAL 1 DAY);
