-- Migration 012: the "Phân quyền" board. Admins switch permissions per role; only the
-- differences from the defaults are stored here.
-- For a database created before this change. Run it ONCE, after 011-photo-retention.sql:
--   phpMyAdmin: select the database, Import, choose this file.
-- Without it the app keeps the default permissions and the board cannot save changes.

CREATE TABLE IF NOT EXISTS role_permissions (
  role        VARCHAR(20)  NOT NULL,
  permission  VARCHAR(50)  NOT NULL,
  allowed     TINYINT(1)   NOT NULL,
  updated_by  INT UNSIGNED NULL,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (role, permission),
  CONSTRAINT fk_role_permissions_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
