-- Migration 011: photo updates for families are deleted after a number of days (default 7).
-- For a database created before this change. Run it ONCE, after 010-remove-ai.sql:
--   phpMyAdmin: select the database, Import, choose this file.
-- Without it the app still uses 7 days; this row only makes the setting visible in phpMyAdmin.
-- Photos already older than the limit are removed the first time the app runs after the update.

INSERT IGNORE INTO settings (setting_key, value) VALUES ('photo_retention_days', '7');
