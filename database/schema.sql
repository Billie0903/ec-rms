-- EC-RMS database schema (MySQL 8+, InnoDB, utf8mb4)
-- Import in phpMyAdmin (Import tab) or run: mysql -u <user> -p < database/schema.sql
-- See docs/ERD.md for the diagram and design notes.

CREATE DATABASE IF NOT EXISTS ec_rms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ec_rms;
SET NAMES utf8mb4;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS restock_requests, stock_movements, stock_batches, stock_items, stock_categories, ai_summaries, family_calls, notification_recipients, notifications, medication_administrations, bed_assignments, beds, rooms, role_permissions, settings, photo_updates, audit_logs, deletion_requests,
  weekly_summaries, schedules, care_notes, vital_signs, medications, health_conditions, allergies,
  resident_relatives, residents, account_invites, users;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name      VARCHAR(100) NOT NULL,
  email          VARCHAR(255) NULL COMMENT 'Sign-in and reset links; optional for relatives',
  phone          VARCHAR(20)  NULL COMMENT 'Sign-in; stored as 0xxxxxxxxx',
  password_hash  VARCHAR(255) NULL COMMENT 'bcrypt; NULL until the invite is activated',
  role           ENUM('admin','office','head_nurse','pharmacist','nurse','relative') NOT NULL,
  is_owner       BOOLEAN NULL COMMENT '1 = the locked Owner Admin (one only); NULL for everyone else',
  status         ENUM('invited','active','disabled') NOT NULL DEFAULT 'invited',
  last_login_at  DATETIME NULL,
  password_changed_at DATETIME NULL COMMENT 'Sessions issued before this are signed out',
  photo_file     VARCHAR(100) NULL COMMENT 'Profile photo in UPLOAD_DIR; optional',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at          DATETIME NULL COMMENT 'Deleted after use: contact details and sign-in removed, name kept for past records',
  delete_requested_at DATETIME NULL COMMENT 'Waiting for the Owner to delete this account',
  delete_requested_by INT UNSIGNED NULL,
  delete_reason       VARCHAR(500) NULL,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_phone (phone),
  UNIQUE KEY uq_users_owner (is_owner),
  KEY idx_users_role_status (role, status),
  CONSTRAINT fk_users_delete_requester FOREIGN KEY (delete_requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_users_owner CHECK (is_owner IS NULL OR (is_owner = 1 AND role = 'admin')),
  CONSTRAINT chk_users_contact CHECK (email IS NOT NULL OR phone IS NOT NULL OR deleted_at IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE account_invites (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  purpose     ENUM('activate','reset') NOT NULL DEFAULT 'activate' COMMENT 'activate = first password; reset = forgotten password',
  token_hash  CHAR(64) NOT NULL COMMENT 'SHA-256 hex of the raw token',
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_invites_token (token_hash),
  CONSTRAINT fk_invites_user    FOREIGN KEY (user_id)    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_invites_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Residents
-- ---------------------------------------------------------------------------
CREATE TABLE residents (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_code       VARCHAR(20)  NOT NULL,
  full_name           VARCHAR(100) NOT NULL,
  date_of_birth       DATE NOT NULL,
  gender              ENUM('male','female','other') NOT NULL,
  photo_file          VARCHAR(100) NULL COMMENT 'File name in UPLOAD_DIR (not public); served by GET /api/files/residents/:id/photo',
  admission_date      DATE NOT NULL,
  status              ENUM('active','hospital','discharged','deceased','archived') NOT NULL DEFAULT 'active',
  mobility_level      ENUM('independent','walking_aid','wheelchair','bedridden') NOT NULL DEFAULT 'independent',
  fall_risk           ENUM('low','medium','high') NOT NULL DEFAULT 'low',
  diet_notes          VARCHAR(255) NULL,
  cognitive_status    VARCHAR(255) NULL,
  primary_doctor      VARCHAR(100) NULL,
  preferred_hospital  VARCHAR(150) NULL,
  primary_nurse_id    INT UNSIGNED NULL COMMENT 'Nurse in charge, set by the Head nurse; target 8 residents each',
  archived_at         DATETIME NULL,
  created_by          INT UNSIGNED NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_residents_code (resident_code),
  KEY idx_residents_status (status),
  KEY idx_residents_name (full_name),
  KEY idx_residents_nurse (primary_nurse_id),
  CONSTRAINT fk_residents_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_residents_nurse   FOREIGN KEY (primary_nurse_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Rooms and beds
-- ---------------------------------------------------------------------------
-- Center-wide settings the Admin can change (room limit, licensed capacity...).
CREATE TABLE settings (
  setting_key  VARCHAR(50)  NOT NULL PRIMARY KEY,
  value        VARCHAR(255) NOT NULL,
  updated_by   INT UNSIGNED NULL,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Changes made on the "Phân quyền" board (PHP app): differences from the default permissions per role.
CREATE TABLE role_permissions (
  role        VARCHAR(20)  NOT NULL,
  permission  VARCHAR(50)  NOT NULL,
  allowed     TINYINT(1)   NOT NULL,
  updated_by  INT UNSIGNED NULL,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (role, permission),
  CONSTRAINT fk_role_permissions_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE rooms (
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
CREATE TABLE beds (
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
CREATE TABLE bed_assignments (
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

-- Who may see which resident (the relative access-control table)
CREATE TABLE resident_relatives (
  id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id           INT UNSIGNED NOT NULL,
  relative_user_id      INT UNSIGNED NOT NULL,
  relationship          VARCHAR(50) NOT NULL,
  access_level          ENUM('full','basic') NOT NULL DEFAULT 'basic',
  photo_consent         BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'May see photo updates (needs access_level = full too)',
  is_emergency_contact  BOOLEAN NOT NULL DEFAULT FALSE,
  is_legal_guardian     BOOLEAN NOT NULL DEFAULT FALSE,
  consent_recorded_at   DATETIME NOT NULL,
  consent_recorded_by   INT UNSIGNED NULL,
  consent_note          VARCHAR(255) NULL,
  active                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_resident_relative (resident_id, relative_user_id),
  KEY idx_rr_relative (relative_user_id, active),
  CONSTRAINT fk_rr_resident FOREIGN KEY (resident_id)         REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_rr_relative FOREIGN KEY (relative_user_id)    REFERENCES users(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_rr_consent  FOREIGN KEY (consent_recorded_by) REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Care records
-- ---------------------------------------------------------------------------
CREATE TABLE allergies (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id  INT UNSIGNED NOT NULL,
  allergen     VARCHAR(100) NOT NULL,
  type         ENUM('drug','food','other') NOT NULL,
  reaction     VARCHAR(255) NULL,
  severity     ENUM('mild','moderate','severe') NOT NULL DEFAULT 'moderate',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_allergies_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE health_conditions (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id  INT UNSIGNED NOT NULL,
  name         VARCHAR(150) NOT NULL,
  since_date   DATE NULL,
  notes        VARCHAR(255) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_conditions_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE medications (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id    INT UNSIGNED NOT NULL,
  name           VARCHAR(150) NOT NULL,
  dosage         VARCHAR(50)  NOT NULL,
  route          ENUM('oral','injection','topical','inhaled','other') NOT NULL DEFAULT 'oral',
  times_of_day   JSON NOT NULL COMMENT 'e.g. ["08:00","20:00"]',
  instructions   VARCHAR(255) NULL,
  start_date     DATE NOT NULL,
  end_date       DATE NULL,
  prescribed_by  VARCHAR(100) NULL,
  item_id        INT UNSIGNED NULL COMMENT 'Stock item it is given from (PHP app); NULL = not matched yet',
  dose_qty       DECIMAL(6,2) NULL COMMENT 'How many units of the item one dose uses, e.g. 1, 0.5, 5',
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_meds_resident (resident_id, active),
  CONSTRAINT fk_meds_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT chk_meds_dates CHECK (end_date IS NULL OR end_date >= start_date)
) ENGINE=InnoDB;

-- One row per dose a nurse records: given, refused or missed. A dose that has no row
-- yet is "not recorded". scheduled_for is the center's local date + the medicine's time.
CREATE TABLE medication_administrations (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  medication_id  INT UNSIGNED NOT NULL,
  scheduled_for  DATETIME NOT NULL COMMENT 'Local date + time from medications.times_of_day',
  status         ENUM('given','refused','missed') NOT NULL,
  note           VARCHAR(255) NULL COMMENT 'Required when refused or missed',
  recorded_by    INT UNSIGNED NULL,
  recorded_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dose (medication_id, scheduled_for),
  KEY idx_dose_day (scheduled_for),
  CONSTRAINT fk_dose_med  FOREIGN KEY (medication_id) REFERENCES medications(id) ON DELETE RESTRICT,
  CONSTRAINT fk_dose_user FOREIGN KEY (recorded_by)   REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE vital_signs (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id       INT UNSIGNED NOT NULL,
  measured_at       DATETIME NOT NULL,
  bp_systolic       SMALLINT UNSIGNED NULL,
  bp_diastolic      SMALLINT UNSIGNED NULL,
  pulse             SMALLINT UNSIGNED NULL,
  temperature_c     DECIMAL(4,1) NULL,
  spo2              TINYINT UNSIGNED NULL,
  weight_kg         DECIMAL(5,1) NULL,
  blood_sugar_mmol  DECIMAL(4,1) NULL,
  recorded_by       INT UNSIGNED NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_vitals_resident_time (resident_id, measured_at),
  CONSTRAINT fk_vitals_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_vitals_user     FOREIGN KEY (recorded_by) REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE care_notes (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id        INT UNSIGNED NOT NULL,
  category           ENUM('daily','health','incident','activity') NOT NULL DEFAULT 'daily',
  note               TEXT NOT NULL,
  visible_to_family  BOOLEAN NOT NULL DEFAULT FALSE,
  author_id          INT UNSIGNED NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_notes_resident_time (resident_id, created_at),
  CONSTRAINT fk_notes_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_notes_author   FOREIGN KEY (author_id)   REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE schedules (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id  INT UNSIGNED NOT NULL,
  title        VARCHAR(150) NOT NULL,
  type         ENUM('activity','appointment','therapy','visit') NOT NULL DEFAULT 'activity',
  start_at     DATETIME NOT NULL,
  end_at       DATETIME NULL,
  location     VARCHAR(150) NULL,
  notes        VARCHAR(255) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_schedules_resident_time (resident_id, start_at),
  CONSTRAINT fk_schedules_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT chk_schedules_time CHECK (end_at IS NULL OR end_at >= start_at)
) ENGINE=InnoDB;

CREATE TABLE weekly_summaries (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id   INT UNSIGNED NOT NULL,
  week_start    DATE NOT NULL,
  content       TEXT NOT NULL,
  source        ENUM('ai','staff') NOT NULL DEFAULT 'staff' COMMENT 'ai = old drafts from the removed AI feature',
  published_at  DATETIME NULL COMMENT 'NULL = draft, not visible to relatives',
  published_by  INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_summary_week (resident_id, week_start),
  CONSTRAINT fk_summaries_resident  FOREIGN KEY (resident_id)  REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_summaries_publisher FOREIGN KEY (published_by) REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

-- Photo updates staff post for the family (about weekly). Files live in UPLOAD_DIR,
-- outside any public folder, and are served only through an authenticated endpoint.
CREATE TABLE photo_updates (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id  INT UNSIGNED NOT NULL,
  file_name    VARCHAR(100) NOT NULL COMMENT 'Resized JPEG in UPLOAD_DIR',
  caption      VARCHAR(500) NULL,
  posted_by    INT UNSIGNED NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_photo_file (file_name),
  KEY idx_photos_resident_time (resident_id, created_at),
  CONSTRAINT fk_photos_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_photos_poster   FOREIGN KEY (posted_by)   REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Workflow and audit
-- ---------------------------------------------------------------------------
CREATE TABLE deletion_requests (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id   INT UNSIGNED NOT NULL,
  requested_by  INT UNSIGNED NOT NULL,
  reason        VARCHAR(500) NOT NULL,
  status        ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
  reviewed_by   INT UNSIGNED NULL,
  review_note   VARCHAR(500) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at   DATETIME NULL,
  KEY idx_dr_status (status, created_at),
  KEY idx_dr_resident (resident_id, status),
  CONSTRAINT fk_dr_resident  FOREIGN KEY (resident_id)  REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_dr_requester FOREIGN KEY (requested_by) REFERENCES users(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_dr_reviewer  FOREIGN KEY (reviewed_by)  REFERENCES users(id)     ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id  INT UNSIGNED NULL,
  action         VARCHAR(50) NOT NULL COMMENT 'e.g. resident.create, resident.archive, user.promote, auth.login',
  entity_type    VARCHAR(50) NOT NULL,
  entity_id      INT UNSIGNED NULL,
  before_data    JSON NULL,
  after_data     JSON NULL,
  ip_address     VARCHAR(45) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_entity (entity_type, entity_id),
  KEY idx_audit_actor_time (actor_user_id, created_at),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- Keeping families informed (week 3, step 7)
-- ---------------------------------------------------------------------------
-- In an emergency staff PHONE the family first; the app logs the call and leaves
-- a bell notification. Titles and emails never carry a diagnosis, medicine name
-- or vital sign: emails only say "there is an update, please sign in / call us".
CREATE TABLE notifications (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id  INT UNSIGNED NOT NULL,
  kind         ENUM('urgent','update','summary','photos') NOT NULL COMMENT 'urgent = please call the center; update = staff message; summary/photos = automatic',
  title        VARCHAR(150) NOT NULL,
  body         VARCHAR(1000) NULL COMMENT 'Shown only inside the app, after sign-in',
  audience     ENUM('all','full') NOT NULL DEFAULT 'all' COMMENT 'full = only relatives with full access',
  created_by   INT UNSIGNED NULL COMMENT 'NULL = sent automatically by the app',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notifications_resident (resident_id, created_at),
  CONSTRAINT fk_notifications_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_notifications_creator  FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

-- Who received a notification, and whether they have read it.
CREATE TABLE notification_recipients (
  notification_id  INT UNSIGNED NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  read_at          DATETIME NULL,
  emailed_at       DATETIME NULL COMMENT 'When the "please sign in" email went out, if any',
  PRIMARY KEY (notification_id, user_id),
  KEY idx_nr_inbox (user_id, read_at),
  CONSTRAINT fk_nr_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  CONSTRAINT fk_nr_user         FOREIGN KEY (user_id)         REFERENCES users(id)         ON DELETE CASCADE
) ENGINE=InnoDB;

-- Phone calls staff make to a family. relative_user_id is NULL for a number that
-- has no account (for example the backup phone on the contract); phone keeps the
-- number actually dialled, even if the account's number changes later.
CREATE TABLE family_calls (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id       INT UNSIGNED NOT NULL,
  relative_user_id  INT UNSIGNED NULL,
  contact_name      VARCHAR(100) NOT NULL,
  phone             VARCHAR(20)  NOT NULL,
  reason            ENUM('hospital','fall','health_change','death','routine','medicine','other') NOT NULL,
  outcome           ENUM('reached','no_answer','busy','wrong_number','left_message') NOT NULL,
  note              VARCHAR(500) NULL,
  called_by         INT UNSIGNED NULL,
  called_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_calls_resident (resident_id, called_at),
  CONSTRAINT fk_calls_resident FOREIGN KEY (resident_id)      REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_calls_relative FOREIGN KEY (relative_user_id) REFERENCES users(id)     ON DELETE SET NULL,
  CONSTRAINT fk_calls_caller   FOREIGN KEY (called_by)        REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

-- Medicine and supplies stock (PHP app). A batch (lô) belongs to one resident (brought by the
-- family or bought for them) or to the center (resident_id NULL). Every change is a movement.
CREATE TABLE stock_categories (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  kind        ENUM('medicine','supply') NOT NULL DEFAULT 'medicine',
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_stock_category (name),
  CONSTRAINT fk_stock_cat_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE stock_items (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id   INT UNSIGNED NOT NULL,
  name          VARCHAR(150) NOT NULL,
  strength      VARCHAR(50)  NULL COMMENT 'e.g. 5mg, 500mg/5ml',
  form          VARCHAR(50)  NULL COMMENT 'e.g. viên nén, siro, kem',
  unit          VARCHAR(20)  NOT NULL COMMENT 'What is counted: viên, ml, gói, ống, chai, cái…',
  count_per_dose BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'FALSE for bottles/tubes: not counted down per dose',
  min_quantity  DECIMAL(10,2) NULL COMMENT 'Center stock below this = needs restocking',
  note          VARCHAR(255) NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_by    INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_stock_item (name, strength, unit),
  KEY idx_stock_item_cat (category_id),
  CONSTRAINT fk_stock_item_cat  FOREIGN KEY (category_id) REFERENCES stock_categories(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stock_item_user FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE stock_batches (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id            INT UNSIGNED NOT NULL,
  resident_id        INT UNSIGNED NULL COMMENT 'NULL = center stock',
  source             ENUM('family','center','prescription','other') NOT NULL,
  quantity_received  DECIMAL(10,2) NOT NULL,
  quantity_left      DECIMAL(10,2) NOT NULL,
  unit_price         DECIMAL(12,0) NULL COMMENT 'VND per unit',
  lot_number         VARCHAR(50)  NULL,
  received_at        DATETIME NOT NULL,
  expiry_date        DATE NULL,
  opened_at          DATE NULL,
  use_within_days    SMALLINT UNSIGNED NULL COMMENT 'Must be used within this many days after opening',
  finished_at        DATETIME NULL COMMENT 'Used up, thrown away or returned',
  brought_by         VARCHAR(100) NULL COMMENT 'Who handed it in (family member, supplier)',
  note               VARCHAR(500) NULL,
  received_by        INT UNSIGNED NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_batch_owner (resident_id, item_id, finished_at),
  KEY idx_batch_item (item_id, finished_at),
  KEY idx_batch_expiry (expiry_date),
  CONSTRAINT fk_batch_item     FOREIGN KEY (item_id)     REFERENCES stock_items(id) ON DELETE RESTRICT,
  CONSTRAINT fk_batch_resident FOREIGN KEY (resident_id) REFERENCES residents(id)   ON DELETE RESTRICT,
  CONSTRAINT fk_batch_user     FOREIGN KEY (received_by) REFERENCES users(id)       ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE stock_movements (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id        INT UNSIGNED NOT NULL,
  batch_id       INT UNSIGNED NULL COMMENT 'NULL when a dose found no stock at all',
  resident_id    INT UNSIGNED NULL COMMENT 'Who it was for',
  kind           ENUM('receive','dose','dose_undo','issue','count','discard','return','open') NOT NULL,
  quantity       DECIMAL(10,2) NOT NULL COMMENT '+ in, - out (0 for open)',
  from_center    BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'Center stock used for a resident',
  dose_id        INT UNSIGNED NULL,
  reason         VARCHAR(50)  NULL,
  note           VARCHAR(500) NULL,
  created_by     INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_move_item_time (item_id, created_at),
  KEY idx_move_resident (resident_id, created_at),
  KEY idx_move_dose (dose_id),
  KEY idx_move_batch (batch_id),
  CONSTRAINT fk_move_item     FOREIGN KEY (item_id)     REFERENCES stock_items(id)   ON DELETE RESTRICT,
  CONSTRAINT fk_move_batch    FOREIGN KEY (batch_id)    REFERENCES stock_batches(id) ON DELETE RESTRICT,
  CONSTRAINT fk_move_resident FOREIGN KEY (resident_id) REFERENCES residents(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_move_user     FOREIGN KEY (created_by)  REFERENCES users(id)         ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE restock_requests (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id          INT UNSIGNED NOT NULL,
  resident_id      INT UNSIGNED NULL COMMENT 'NULL = center stock below its minimum',
  status           ENUM('open','called','closed','cancelled') NOT NULL DEFAULT 'open',
  days_left        DECIMAL(6,1) NULL,
  notification_id  INT UNSIGNED NULL COMMENT 'Message sent to the family',
  call_id          INT UNSIGNED NULL COMMENT 'Last follow-up call by a nurse',
  promised_date    DATE NULL COMMENT 'When the family said they would bring it',
  note             VARCHAR(500) NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  closed_at        DATETIME NULL,
  closed_by        INT UNSIGNED NULL,
  closed_manually  TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Closed by staff: not raised again until more stock comes in',
  KEY idx_restock_open (status, resident_id, item_id),
  CONSTRAINT fk_restock_item     FOREIGN KEY (item_id)         REFERENCES stock_items(id)   ON DELETE RESTRICT,
  CONSTRAINT fk_restock_resident FOREIGN KEY (resident_id)     REFERENCES residents(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_restock_notif    FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE SET NULL,
  CONSTRAINT fk_restock_call     FOREIGN KEY (call_id)         REFERENCES family_calls(id)  ON DELETE SET NULL,
  CONSTRAINT fk_restock_user     FOREIGN KEY (closed_by)       REFERENCES users(id)         ON DELETE SET NULL
) ENGINE=InnoDB;

ALTER TABLE medications ADD CONSTRAINT fk_meds_item FOREIGN KEY (item_id) REFERENCES stock_items(id) ON DELETE SET NULL;
