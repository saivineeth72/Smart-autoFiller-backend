-- Add fileUrl column to resumes table for S3 integration
-- Migration: 003_add_fileurl_column.sql

-- Add fileUrl column to store S3 URLs
ALTER TABLE resumes ADD COLUMN IF NOT EXISTS fileUrl TEXT;

-- Add index for fileUrl lookups
CREATE INDEX IF NOT EXISTS idx_resumes_fileurl ON resumes (fileUrl);

-- Update existing S3 records to have fileUrl
-- This will be handled by the migration script

