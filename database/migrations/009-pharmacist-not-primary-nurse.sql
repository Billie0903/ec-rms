-- Migration 009: the pharmacist is no longer a primary-nurse choice (Leah, 2026-12-17).
-- For a database created before this change. Run it ONCE, after 008-user-photos.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it.
-- Residents whose primary nurse is a pharmacist go back to "Chưa phân công"
-- so the Head nurse can reassign them on the Phân công điều dưỡng page.
UPDATE residents r
  JOIN users u ON u.id = r.primary_nurse_id
   SET r.primary_nurse_id = NULL
 WHERE u.role = 'pharmacist';
