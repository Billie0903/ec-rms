-- Migration 008: optional profile photos for staff and relatives.
-- For a database created before this change. Run it ONCE, after 007-ai-summaries.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it: schema.sql already includes it.

USE ec_rms;
SET NAMES utf8mb4;

ALTER TABLE users
  ADD COLUMN photo_file VARCHAR(100) NULL COMMENT 'Profile photo in UPLOAD_DIR; optional' AFTER password_changed_at;
