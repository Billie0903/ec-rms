-- Upgrade an existing EC-RMS database to the six staff/family roles and the locked Owner account.
-- Run once, in phpMyAdmin (Import tab) or: mysql -u root -p ec_rms < database/migrations/001-roles-and-owner.sql
-- A fresh install does NOT need this: schema.sql already has these changes.
-- What it does:
--   1. Adds the new roles (Operator accounts become Nurse).
--   2. Adds users.is_owner and marks the oldest active Admin as the Owner.
--   3. Adds an inactive placeholder second Admin if there is only one Admin.

USE ec_rms;

-- 1. Roles: widen the list, convert Operators, then drop 'operator'.
ALTER TABLE users MODIFY role ENUM('admin','operator','office','head_nurse','pharmacist','nurse','relative') NOT NULL;
UPDATE users SET role = 'nurse' WHERE role = 'operator';
ALTER TABLE users MODIFY role ENUM('admin','office','head_nurse','pharmacist','nurse','relative') NOT NULL;

-- 2. Owner flag: 1 for exactly one Admin, NULL for everyone else (UNIQUE allows many NULLs).
ALTER TABLE users
  ADD COLUMN is_owner BOOLEAN NULL COMMENT '1 = the locked Owner Admin (one only); NULL for everyone else' AFTER role,
  ADD UNIQUE KEY uq_users_owner (is_owner),
  ADD CONSTRAINT chk_users_owner CHECK (is_owner IS NULL OR (is_owner = 1 AND role = 'admin'));

UPDATE users SET is_owner = 1
 WHERE id = (SELECT id FROM (SELECT MIN(id) AS id FROM users WHERE role = 'admin' AND status = 'active') AS first_admin);

-- 3. Placeholder second Admin: no password, status 'invited', so nobody can sign in until it is activated
--    from an invite link (Accounts page, "Gửi lại lời mời"). Change its email there first if needed.
INSERT INTO users (full_name, email, phone, password_hash, role, is_owner, status)
SELECT 'Quản trị viên dự phòng', 'admin2@ecrms.test', NULL, NULL, 'admin', NULL, 'invited'
  FROM DUAL
 WHERE (SELECT COUNT(*) FROM users WHERE role = 'admin') = 1
   AND NOT EXISTS (SELECT 1 FROM users WHERE email = 'admin2@ecrms.test');
