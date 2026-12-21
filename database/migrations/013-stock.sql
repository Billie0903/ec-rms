-- Migration 013: medicine and supplies stock (kho thuốc & vật tư).
-- For a database created before this change. Run it ONCE, after 012-role-permissions.sql:
--   phpMyAdmin: select the database, Import, choose this file.

-- Calls to a family about medicine running low.
ALTER TABLE family_calls MODIFY reason ENUM('hospital','fall','health_change','death','routine','medicine','other') NOT NULL;

ALTER TABLE medications
  ADD COLUMN item_id  INT UNSIGNED NULL COMMENT 'Stock item it is given from; NULL = not matched yet' AFTER prescribed_by,
  ADD COLUMN dose_qty DECIMAL(6,2) NULL COMMENT 'How many units of the item one dose uses' AFTER item_id;

-- Medicine and supplies stock (PHP app). A batch (lô) belongs to one resident (brought by the
-- family or bought for them) or to the center (resident_id NULL). Every change is a movement.
CREATE TABLE stock_categories (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  kind        ENUM('medicine','supply') NOT NULL DEFAULT 'medicine',
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_stock_category (name),
  CONSTRAINT fk_stock_cat_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE stock_items (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id   INT UNSIGNED NOT NULL,
  name          VARCHAR(150) NOT NULL,
  strength      VARCHAR(50)  NULL COMMENT 'e.g. 5mg, 500mg/5ml',
  form          VARCHAR(50)  NULL COMMENT 'e.g. viên nén, siro, kem',
  unit          VARCHAR(20)  NOT NULL COMMENT 'What is counted: viên, ml, gói, ống, chai, cái…',
  count_per_dose BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'FALSE for bottles/tubes: not counted down per dose',
  min_quantity  DECIMAL(10,2) NULL COMMENT 'Center stock below this = needs restocking',
  note          VARCHAR(255) NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_by    INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_stock_item (name, strength, unit),
  KEY idx_stock_item_cat (category_id),
  CONSTRAINT fk_stock_item_cat  FOREIGN KEY (category_id) REFERENCES stock_categories(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stock_item_user FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE stock_batches (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id            INT UNSIGNED NOT NULL,
  resident_id        INT UNSIGNED NULL COMMENT 'NULL = center stock',
  source             ENUM('family','center','prescription','other') NOT NULL,
  quantity_received  DECIMAL(10,2) NOT NULL,
  quantity_left      DECIMAL(10,2) NOT NULL,
  unit_price         DECIMAL(12,0) NULL COMMENT 'VND per unit',
  lot_number         VARCHAR(50)  NULL,
  received_at        DATETIME NOT NULL,
  expiry_date        DATE NULL,
  opened_at          DATE NULL,
  use_within_days    SMALLINT UNSIGNED NULL COMMENT 'Must be used within this many days after opening',
  finished_at        DATETIME NULL COMMENT 'Used up, thrown away or returned',
  brought_by         VARCHAR(100) NULL COMMENT 'Who handed it in (family member, supplier)',
  note               VARCHAR(500) NULL,
  received_by        INT UNSIGNED NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_batch_owner (resident_id, item_id, finished_at),
  KEY idx_batch_item (item_id, finished_at),
  KEY idx_batch_expiry (expiry_date),
  CONSTRAINT fk_batch_item     FOREIGN KEY (item_id)     REFERENCES stock_items(id) ON DELETE RESTRICT,
  CONSTRAINT fk_batch_resident FOREIGN KEY (resident_id) REFERENCES residents(id)   ON DELETE RESTRICT,
  CONSTRAINT fk_batch_user     FOREIGN KEY (received_by) REFERENCES users(id)       ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE stock_movements (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id        INT UNSIGNED NOT NULL,
  batch_id       INT UNSIGNED NULL COMMENT 'NULL when a dose found no stock at all',
  resident_id    INT UNSIGNED NULL COMMENT 'Who it was for',
  kind           ENUM('receive','dose','dose_undo','issue','count','discard','return','open') NOT NULL,
  quantity       DECIMAL(10,2) NOT NULL COMMENT '+ in, - out (0 for open)',
  from_center    BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'Center stock used for a resident',
  dose_id        INT UNSIGNED NULL,
  reason         VARCHAR(50)  NULL,
  note           VARCHAR(500) NULL,
  created_by     INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_move_item_time (item_id, created_at),
  KEY idx_move_resident (resident_id, created_at),
  KEY idx_move_dose (dose_id),
  KEY idx_move_batch (batch_id),
  CONSTRAINT fk_move_item     FOREIGN KEY (item_id)     REFERENCES stock_items(id)   ON DELETE RESTRICT,
  CONSTRAINT fk_move_batch    FOREIGN KEY (batch_id)    REFERENCES stock_batches(id) ON DELETE RESTRICT,
  CONSTRAINT fk_move_resident FOREIGN KEY (resident_id) REFERENCES residents(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_move_user     FOREIGN KEY (created_by)  REFERENCES users(id)         ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE restock_requests (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id          INT UNSIGNED NOT NULL,
  resident_id      INT UNSIGNED NULL COMMENT 'NULL = center stock below its minimum',
  status           ENUM('open','called','closed','cancelled') NOT NULL DEFAULT 'open',
  days_left        DECIMAL(6,1) NULL,
  notification_id  INT UNSIGNED NULL COMMENT 'Message sent to the family',
  call_id          INT UNSIGNED NULL COMMENT 'Last follow-up call by a nurse',
  promised_date    DATE NULL COMMENT 'When the family said they would bring it',
  note             VARCHAR(500) NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  closed_at        DATETIME NULL,
  closed_by        INT UNSIGNED NULL,
  closed_manually  TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Closed by staff: not raised again until more stock comes in',
  KEY idx_restock_open (status, resident_id, item_id),
  CONSTRAINT fk_restock_item     FOREIGN KEY (item_id)         REFERENCES stock_items(id)   ON DELETE RESTRICT,
  CONSTRAINT fk_restock_resident FOREIGN KEY (resident_id)     REFERENCES residents(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_restock_notif    FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE SET NULL,
  CONSTRAINT fk_restock_call     FOREIGN KEY (call_id)         REFERENCES family_calls(id)  ON DELETE SET NULL,
  CONSTRAINT fk_restock_user     FOREIGN KEY (closed_by)       REFERENCES users(id)         ON DELETE SET NULL
) ENGINE=InnoDB;

ALTER TABLE medications ADD CONSTRAINT fk_meds_item FOREIGN KEY (item_id) REFERENCES stock_items(id) ON DELETE SET NULL;
