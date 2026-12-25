-- Deleting accounts: Office and other Admins ask, the Owner deletes.
-- Run once in phpMyAdmin on an existing database (new installs have it from install.sql).
ALTER TABLE users
  ADD COLUMN deleted_at DATETIME NULL COMMENT 'Deleted after use: contact details and sign-in removed, name kept for past records',
  ADD COLUMN delete_requested_at DATETIME NULL COMMENT 'Waiting for the Owner to delete this account',
  ADD COLUMN delete_requested_by INT UNSIGNED NULL,
  ADD COLUMN delete_reason VARCHAR(500) NULL,
  ADD CONSTRAINT fk_users_delete_requester FOREIGN KEY (delete_requested_by) REFERENCES users(id) ON DELETE SET NULL;

-- A deleted account keeps no email or phone, so the same ones can be used for a new account.
ALTER TABLE users DROP CONSTRAINT chk_users_contact;
ALTER TABLE users ADD CONSTRAINT chk_users_contact CHECK (email IS NOT NULL OR phone IS NOT NULL OR deleted_at IS NOT NULL);
