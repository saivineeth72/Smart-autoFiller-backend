-- PostgreSQL Schema for Job Application Builder
-- Migration: 001_initial_schema.sql

-- Enable UUID extension for PostgreSQL
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(255) PRIMARY KEY,
  firstName VARCHAR(255) NOT NULL,
  lastName VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Resumes table with enhanced schema
CREATE TABLE IF NOT EXISTS resumes (
  id VARCHAR(255) PRIMARY KEY,
  userId VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  fileName VARCHAR(255) NOT NULL,
  filePath VARCHAR(255) NOT NULL,
  fileSize INTEGER,
  
  -- Personal Information
  firstName VARCHAR(255),
  lastName VARCHAR(255),
  email VARCHAR(255),
  phone VARCHAR(255),
  linkedin VARCHAR(255),
  address1 VARCHAR(255),
  address2 VARCHAR(255),
  city VARCHAR(255),
  state VARCHAR(255),
  postal VARCHAR(255),
  
  -- Eligibility & Status
  sponsorship VARCHAR(255),
  residentStatus VARCHAR(255),
  workedBefore BOOLEAN DEFAULT FALSE,
  
  -- EEO & Demographics
  disabilityStatus VARCHAR(255),
  gender VARCHAR(255),
  race VARCHAR(255),
  militaryStatus VARCHAR(255),
  
  -- Skills & Experience Data (JSON)
  skills TEXT,
  workExperiences TEXT,
  educations TEXT,
  
  isDefault BOOLEAN DEFAULT FALSE,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  
  FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE
);

-- Job Applications table
CREATE TABLE IF NOT EXISTS job_applications (
  id VARCHAR(255) PRIMARY KEY,
  userId VARCHAR(255) NOT NULL,
  resumeId VARCHAR(255) NOT NULL,
  jobUrl VARCHAR(255) NOT NULL,
  companyName VARCHAR(255),
  jobTitle VARCHAR(255),
  status VARCHAR(50) DEFAULT 'pending',
  applicationDate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  
  FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE,
  FOREIGN KEY (resumeId) REFERENCES resumes (id) ON DELETE CASCADE
);

-- Application Events table (for tracking application status)
CREATE TABLE IF NOT EXISTS application_events (
  id VARCHAR(255) PRIMARY KEY DEFAULT uuid_generate_v4(),
  applicationId VARCHAR(255) NOT NULL,
  eventType VARCHAR(100) NOT NULL,
  eventData TEXT,
  createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  
  FOREIGN KEY (applicationId) REFERENCES job_applications (id) ON DELETE CASCADE
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_resumes_userId ON resumes (userId);
CREATE INDEX IF NOT EXISTS idx_resumes_isDefault ON resumes (isDefault);
CREATE INDEX IF NOT EXISTS idx_job_applications_userId ON job_applications (userId);
CREATE INDEX IF NOT EXISTS idx_job_applications_resumeId ON job_applications (resumeId);
CREATE INDEX IF NOT EXISTS idx_job_applications_status ON job_applications (status);
CREATE INDEX IF NOT EXISTS idx_application_events_applicationId ON application_events (applicationId);

-- Update trigger for resumes table
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updatedAt = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_resumes_updated_at 
  BEFORE UPDATE ON resumes 
  FOR EACH ROW 
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at 
  BEFORE UPDATE ON users 
  FOR EACH ROW 
  EXECUTE FUNCTION update_updated_at_column();
