-- Migration 002: rooms, beds and bed placements (week 3, step 3).
-- For a database created before this change. Run it ONCE, after 001-roles-and-owner.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
--   or: mysql -u root ec_rms < database/migrations/002-rooms-and-beds.sql
-- A fresh install does not need it: schema.sql + seed.sql already include all of this.
--
-- What it does:
--   1. Creates settings, rooms, beds and bed_assignments.
--   2. Loads the 13 rooms and 40 beds from the asset inventory (D201's beds out of service).
--   3. Turns each resident's old free-text room (e.g. "A103") into a bed in that room,
--      in order of resident id. Residents whose room does not exist or is full get no
--      bed: they show under "Chưa xếp giường" for Office to place.
--   4. Removes the old residents.room column.

USE ec_rms;
SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- Rooms and beds
-- ---------------------------------------------------------------------------
-- Center-wide settings the Admin can change (room limit, licensed capacity...).
CREATE TABLE IF NOT EXISTS settings (
  setting_key  VARCHAR(50)  NOT NULL PRIMARY KEY,
  value        VARCHAR(255) NOT NULL,
  updated_by   INT UNSIGNED NULL,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rooms (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(20)  NOT NULL COMMENT 'A201, C01, CSĐB',
  name        VARCHAR(100) NULL COMMENT 'Optional display name, e.g. Phòng chăm sóc đặc biệt',
  room_type   ENUM('vip','standard','special_care') NOT NULL DEFAULT 'standard',
  floor       TINYINT UNSIGNED NULL,
  zone        VARCHAR(10)  NULL COMMENT 'Building block: A, C, D',
  note        VARCHAR(255) NULL,
  status      ENUM('open','closed') NOT NULL DEFAULT 'open',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rooms_code (code)
) ENGINE=InnoDB;

-- A bed is never deleted (old placements point to it). Shrinking a room marks its
-- last beds 'removed'; growing it brings them back first.
CREATE TABLE IF NOT EXISTS beds (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  room_id     INT UNSIGNED NOT NULL,
  position    TINYINT UNSIGNED NOT NULL COMMENT '1..8 within the room',
  code        VARCHAR(30) NOT NULL COMMENT 'Room code + position: A201-1',
  status      ENUM('in_service','out_of_service','removed') NOT NULL DEFAULT 'in_service',
  note        VARCHAR(255) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_beds_code (code),
  UNIQUE KEY uq_beds_room_position (room_id, position),
  CONSTRAINT fk_beds_room FOREIGN KEY (room_id) REFERENCES rooms(id)
) ENGINE=InnoDB;

-- Who is in which bed, from when to when. Whether a bed is free is worked out from
-- here (end_at IS NULL), never stored twice. The two generated columns let the
-- database itself allow only one current bed per resident and one current resident per bed.
CREATE TABLE IF NOT EXISTS bed_assignments (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id      INT UNSIGNED NOT NULL,
  bed_id           INT UNSIGNED NOT NULL,
  start_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  end_at           DATETIME NULL,
  end_reason       ENUM('moved','discharged','deceased','archived') NULL,
  note             VARCHAR(255) NULL,
  gender_warning   BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'Placed despite residents of another gender in the room',
  created_by       INT UNSIGNED NULL,
  ended_by         INT UNSIGNED NULL,
  current_resident INT UNSIGNED AS (IF(end_at IS NULL, resident_id, NULL)) STORED,
  current_bed      INT UNSIGNED AS (IF(end_at IS NULL, bed_id, NULL)) STORED,
  UNIQUE KEY uq_ba_current_resident (current_resident),
  UNIQUE KEY uq_ba_current_bed (current_bed),
  KEY idx_ba_resident (resident_id, start_at),
  CONSTRAINT fk_ba_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ba_bed      FOREIGN KEY (bed_id)      REFERENCES beds(id),
  CONSTRAINT fk_ba_creator  FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_ba_ender    FOREIGN KEY (ended_by)    REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Rooms and beds: the 13 rooms and 40 beds of the asset inventory (BC phòng SAO MAI NỘI BÀI).
-- A201, A202 and D301 have no beds yet; D201's 3 beds are not assembled (out of service).
INSERT INTO settings (setting_key, value) VALUES ('max_rooms', '21'), ('licensed_capacity', '75'), ('bed_holds_enabled', '0');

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

-- 3. Old room text -> beds (living residents only).
INSERT INTO bed_assignments (resident_id, bed_id, start_at)
SELECT x.id, b.id, x.admission_date
  FROM (SELECT r.id, r.room, r.admission_date,
               ROW_NUMBER() OVER (PARTITION BY r.room ORDER BY r.id) AS rn
          FROM residents r
          JOIN rooms rm ON rm.code = UPPER(TRIM(r.room))
         WHERE r.status IN ('active', 'hospital')) x
  JOIN rooms rm ON rm.code = UPPER(TRIM(x.room))
  JOIN beds b ON b.room_id = rm.id AND b.position = x.rn AND b.status = 'in_service';

-- Who still needs a bed (shown so you can note them down before the column goes):
SELECT r.resident_code, r.full_name, r.room AS old_room
  FROM residents r LEFT JOIN bed_assignments ba ON ba.current_resident = r.id
 WHERE r.status IN ('active', 'hospital') AND ba.id IS NULL;

-- 4. The room now comes from the bed placement.
ALTER TABLE residents DROP COLUMN room;
