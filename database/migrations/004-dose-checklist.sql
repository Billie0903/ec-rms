-- Migration 004: daily dose checklist (week 3, step 5).
-- For a database created before this change. Run it ONCE, after 003-primary-nurse.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it: schema.sql + seed.sql already include it.

USE ec_rms;
SET NAMES utf8mb4;

-- One row per dose actually recorded. A dose not recorded yet has no row:
-- the checklist works out what is due from medications.times_of_day.
CREATE TABLE medication_administrations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  medication_id INT UNSIGNED NOT NULL,
  scheduled_for DATETIME NOT NULL COMMENT 'Day + time of the dose, center time',
  status ENUM('given','refused','missed') NOT NULL,
  note VARCHAR(255) NULL COMMENT 'Required when refused or missed',
  recorded_by INT UNSIGNED NULL,
  recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dose (medication_id, scheduled_for),
  KEY idx_dose_day (scheduled_for),
  CONSTRAINT fk_dose_med FOREIGN KEY (medication_id) REFERENCES medications(id) ON DELETE RESTRICT,
  CONSTRAINT fk_dose_user FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
