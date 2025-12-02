# S3 Integration for Resume Uploads

This guide explains how to set up and use Amazon S3 for storing resume files in your job application builder.

## Overview

Your resume manager now stores uploaded files in Amazon S3 instead of local storage, providing:
- **Persistence**: Files survive container restarts and deployments
- **Scalability**: Multiple container instances can access the same files
- **Reliability**: S3 provides 99.99% availability
- **Cost-effectiveness**: Pay only for storage and requests

## Prerequisites

1. **AWS Account** with appropriate permissions
2. **S3 Bucket** for storing resume files
3. **IAM User/Role** with S3 access permissions
4. **Environment Variables** configured

## Setup Instructions

### 1. Create S3 Bucket

```bash
# Using AWS CLI
aws s3 mb s3://job-app-builder-resumes --region us-east-1

# Or create via AWS Console
# - Go to S3 Console
# - Click "Create bucket"
# - Name: job-app-builder-resumes
# - Region: us-east-1 (or your preferred region)
```

### 2. Configure Bucket Permissions

Create a bucket policy for secure access:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowResumeAccess",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::YOUR-ACCOUNT-ID:user/YOUR-IAM-USER"
      },
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": "arn:aws:s3:::job-app-builder-resumes/*"
    }
  ]
}
```

### 3. Set Environment Variables

Add these to your `.env` file:

```bash
# AWS Configuration
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
S3_BUCKET_NAME=job-app-builder-resumes

# Optional: File upload settings
MAX_FILE_SIZE=10485760  # 10MB
ALLOWED_FILE_TYPES=pdf,docx
```

### 4. For Production (ECS)

In production, use IAM roles instead of access keys:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": "arn:aws:s3:::job-app-builder-resumes/*"
    }
  ]
}
```

Attach this policy to your ECS task execution role.

## Migration from Local Storage

### Option 1: Use Migration Script

Run the provided migration script to upload existing files:

```bash
node migrate-resumes-to-s3.js
```

This script will:
1. Find all resumes in your database
2. Upload local files to S3
3. Update database records with S3 keys
4. Provide a summary of the migration

### Option 2: Manual Migration

1. Upload files manually to S3
2. Update database `filePath` fields with S3 keys
3. Delete local files from `server/uploads/`

## How It Works

### File Upload Flow

1. **Client uploads** resume file via `POST /api/resumes`
2. **Server receives** file using Multer (temporary local storage)
3. **File uploaded** to S3 with unique key: `resumes/{userId}/{timestamp}-{random}.pdf`
4. **Database updated** with S3 key (not local path)
5. **Temporary file** cleaned up from local storage
6. **Response includes** S3 URL for file access

### File Access Flow

1. **Client requests** resume data via `GET /api/resumes`
2. **Server generates** S3 URLs for each resume
3. **Client can access** files directly from S3 URLs
4. **No server bandwidth** used for file serving

### File Update Flow

1. **Client uploads** new file via `PUT /api/resumes/{id}`
2. **Old file deleted** from S3
3. **New file uploaded** to S3
4. **Database updated** with new S3 key
5. **Temporary file** cleaned up

## API Changes

### Resume Upload Response

```json
{
  "message": "Resume uploaded successfully",
  "resume": {
    "id": "resume-id",
    "title": "Resume Title",
    "fileName": "original-name.pdf",
    "filePath": "resumes/123/1234567890-abc123.pdf",
    "fileUrl": "https://bucket.s3.region.amazonaws.com/resumes/123/1234567890-abc123.pdf",
    "fileSize": 1024000
  }
}
```

### Resume List Response

Each resume now includes a `fileUrl` field:

```json
[
  {
    "id": "resume-id",
    "title": "Resume Title",
    "fileName": "original-name.pdf",
    "filePath": "resumes/123/1234567890-abc123.pdf",
    "fileUrl": "https://bucket.s3.region.amazonaws.com/resumes/123/1234567890-abc123.pdf",
    "fileSize": 1024000,
    // ... other fields
  }
]
```

## Security Considerations

### File Access Control

- Files are organized by user ID: `resumes/{userId}/{filename}`
- Users can only access their own files
- S3 bucket should not be publicly accessible

### File Validation

- File type validation (PDF, DOCX)
- File size limits (10MB default)
- Malware scanning (consider AWS GuardDuty)

### CORS Configuration

If accessing S3 directly from frontend, configure CORS:

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["GET"],
    "AllowedOrigins": ["https://yourdomain.com"],
    "ExposeHeaders": []
  }
]
```

## Monitoring and Maintenance

### CloudWatch Metrics

Monitor S3 usage:
- `NumberOfObjects`
- `BucketSizeBytes`
- `AllRequests`
- `GetRequests`
- `PutRequests`

### Lifecycle Policies

Consider setting up lifecycle policies:
- Move old files to IA storage after 30 days
- Move to Glacier after 90 days
- Delete after 1 year (if applicable)

### Cost Optimization

- Use S3 Intelligent Tiering for automatic cost optimization
- Monitor storage usage and costs
- Consider S3 Transfer Acceleration for better upload performance

## Troubleshooting

### Common Issues

1. **Access Denied**: Check IAM permissions and bucket policy
2. **File Not Found**: Verify S3 key in database matches actual file
3. **Upload Failures**: Check file size limits and network connectivity
4. **Migration Errors**: Ensure local files exist and are accessible

### Debug Commands

```bash
# Check S3 bucket contents
aws s3 ls s3://job-app-builder-resumes --recursive

# Check specific file
aws s3 ls s3://job-app-builder-resumes/resumes/123/

# Download file for verification
aws s3 cp s3://job-app-builder-resumes/resumes/123/file.pdf ./downloaded.pdf
```

## Benefits of S3 Integration

✅ **Production Ready**: Files persist across deployments  
✅ **Scalable**: Multiple container instances can access files  
✅ **Cost Effective**: Pay only for storage and requests  
✅ **Reliable**: 99.99% availability SLA  
✅ **Secure**: IAM-based access control  
✅ **Fast**: Global CDN with CloudFront integration  

## Next Steps

1. **Test locally** with your AWS credentials
2. **Run migration** to move existing files
3. **Deploy to production** with IAM roles
4. **Monitor usage** and costs
5. **Consider CloudFront** for faster file delivery

Your resume manager is now cloud-native and production-ready! 🚀

