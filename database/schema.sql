-- EC-RMS database schema (MySQL 8+, InnoDB, utf8mb4)
-- Import in phpMyAdmin (Import tab) or run: mysql -u <user> -p < database/schema.sql
-- See docs/ERD.md for the diagram and design notes.

CREATE DATABASE IF NOT EXISTS ec_rms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ec_rms;
SET NAMES utf8mb4;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS ai_summaries, family_calls, notification_recipients, notifications, medication_administrations, bed_assignments, beds, rooms, settings, photo_updates, audit_logs, deletion_requests,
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
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_phone (phone),
  UNIQUE KEY uq_users_owner (is_owner),
  KEY idx_users_role_status (role, status),
  CONSTRAINT chk_users_owner CHECK (is_owner IS NULL OR (is_owner = 1 AND role = 'admin')),
  CONSTRAINT chk_users_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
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
  source        ENUM('ai','staff') NOT NULL DEFAULT 'staff',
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
  reason            ENUM('hospital','fall','health_change','death','routine','other') NOT NULL,
  outcome           ENUM('reached','no_answer','busy','wrong_number','left_message') NOT NULL,
  note              VARCHAR(500) NULL,
  called_by         INT UNSIGNED NULL,
  called_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_calls_resident (resident_id, called_at),
  CONSTRAINT fk_calls_resident FOREIGN KEY (resident_id)      REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_calls_relative FOREIGN KEY (relative_user_id) REFERENCES users(id)     ON DELETE SET NULL,
  CONSTRAINT fk_calls_caller   FOREIGN KEY (called_by)        REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- AI summaries (week 3, step 9): a cache, so the same facts are not sent twice.
-- ---------------------------------------------------------------------------
-- The prompt never holds the resident's name, staff or relative names, phone
-- numbers or room. input_hash is a SHA-256 of the facts that were sent: a new
-- note or vital sign changes it, and the summary is written again.
CREATE TABLE ai_summaries (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id  INT UNSIGNED NOT NULL,
  audience     ENUM('staff','family_full','family_basic','weekly_draft') NOT NULL,
  input_hash   CHAR(64) NOT NULL,
  content      TEXT NOT NULL,
  model        VARCHAR(60) NOT NULL,
  created_by   INT UNSIGNED NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ai_lookup (resident_id, audience, input_hash, created_at),
  CONSTRAINT fk_ai_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ai_creator  FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;
