-- Migration 006: notifications for families and the call log (week 3, step 7).
-- For a database created before this change. Run it ONCE, after 005-phone-sign-in.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it: schema.sql + seed.sql already include it.

USE ec_rms;
SET NAMES utf8mb4;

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
