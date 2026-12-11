-- Migration 007: cache for AI summaries (week 3, step 9).
-- For a database created before this change. Run it ONCE, after 006-family-notifications.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it: schema.sql already includes it.

USE ec_rms;
SET NAMES utf8mb4;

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
  CONSTRAINT fk_ai_resident FOREIGN KEY (resident_id) REFERENCES residents(id) ON DELETE CASCADE,
  CONSTRAINT fk_ai_creator  FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;
