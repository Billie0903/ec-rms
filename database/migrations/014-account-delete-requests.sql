-- Office and other Admins ask the Owner to delete an account that was never activated.
-- Run once in phpMyAdmin on an existing database (new installs have it from install.sql).
ALTER TABLE users
  ADD COLUMN delete_requested_at DATETIME NULL COMMENT 'Waiting for the Owner to delete this account',
  ADD COLUMN delete_requested_by INT UNSIGNED NULL,
  ADD COLUMN delete_reason VARCHAR(500) NULL,
  ADD CONSTRAINT fk_users_delete_requester FOREIGN KEY (delete_requested_by) REFERENCES users(id) ON DELETE SET NULL;
