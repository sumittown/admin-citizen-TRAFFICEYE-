-- Migration 004: Add remarks column to report_status_history
-- Aligns the schema with PROJECT_BRIEF §10 which specifies admin notes
-- alongside status transitions.

ALTER TABLE report_status_history ADD COLUMN IF NOT EXISTS remarks TEXT;
