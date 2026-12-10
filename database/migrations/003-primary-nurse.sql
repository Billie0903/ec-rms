-- Migration 003: primary nurse per resident (week 3, step 4).
-- For a database created before this change. Run it ONCE, after 002-rooms-and-beds.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it: schema.sql + seed.sql already include it.

USE ec_rms;
SET NAMES utf8mb4;

ALTER TABLE residents
  ADD COLUMN primary_nurse_id INT UNSIGNED NULL COMMENT 'Nurse in charge, set by the Head nurse; target 8 residents each' AFTER preferred_hospital,
  ADD KEY idx_residents_nurse (primary_nurse_id),
  ADD CONSTRAINT fk_residents_nurse FOREIGN KEY (primary_nurse_id) REFERENCES users(id) ON DELETE SET NULL;

INSERT IGNORE INTO settings (setting_key, value) VALUES ('nurse_target', '8');
