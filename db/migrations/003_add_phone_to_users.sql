-- Add phone column to users table
-- Phone is optional (nullable), unique, and indexed for lookup performance.
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20) UNIQUE;
