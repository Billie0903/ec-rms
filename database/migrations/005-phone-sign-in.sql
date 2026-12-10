-- Migration 005: sign in with a phone number or an email, and password reset (week 3, step 6).
-- For a database created before this change. Run it ONCE, after 004-dose-checklist.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it: schema.sql + seed.sql already include it.

USE ec_rms;
SET NAMES utf8mb4;

-- 1. Phone numbers in one form, 0xxxxxxxxx, so "0912 000 004" and "+84912000004" match.
UPDATE users SET phone = NULLIF(REPLACE(REPLACE(REPLACE(TRIM(phone), ' ', ''), '.', ''), '-', ''), '');
UPDATE users SET phone = CONCAT('0', SUBSTRING(phone, 4)) WHERE phone LIKE '+84%';

-- 2. Two accounts can't share a phone number. If step 3 below fails with "Duplicate entry",
--    this lists the numbers used twice: fix them in Tài khoản, then run this file again.
SELECT phone, GROUP_CONCAT(CONCAT(id, ' ', full_name) SEPARATOR ', ') AS accounts
  FROM users WHERE phone IS NOT NULL GROUP BY phone HAVING COUNT(*) > 1;

-- 3. Email becomes optional (a relative may sign in with a phone only); every account needs one or the other.
ALTER TABLE users
  MODIFY email VARCHAR(255) NULL COMMENT 'Sign-in and reset links; optional for relatives',
  MODIFY phone VARCHAR(20) NULL COMMENT 'Sign-in; stored as 0xxxxxxxxx',
  ADD COLUMN password_changed_at DATETIME NULL COMMENT 'Sessions issued before this are signed out' AFTER last_login_at,
  ADD UNIQUE KEY uq_users_phone (phone),
  ADD CONSTRAINT chk_users_contact CHECK (email IS NOT NULL OR phone IS NOT NULL);

-- 4. Links are now for activation or for a password reset.
ALTER TABLE account_invites
  ADD COLUMN purpose ENUM('activate','reset') NOT NULL DEFAULT 'activate'
    COMMENT 'activate = first password; reset = forgotten password' AFTER user_id;
