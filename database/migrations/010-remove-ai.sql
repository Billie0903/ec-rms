-- Migration 010: remove the AI summaries feature.
-- For a database created before this change. Run it ONCE, after 009-pharmacist-not-primary-nurse.sql:
--   phpMyAdmin: select the ec_rms database, Import, choose this file.
-- A fresh install does not need it: schema.sql no longer has the table.
-- Weekly summaries that staff once started from an AI draft are kept as they are.

USE ec_rms;

DROP TABLE IF EXISTS ai_summaries;
