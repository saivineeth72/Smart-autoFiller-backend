# AWS Deployment Guide

This guide covers multiple AWS deployment options for the Job Application Builder.

## Deployment Options

### 1. AWS ECS with Fargate (Recommended)

#### Prerequisites
- AWS CLI configured
- Docker installed
- AWS account with appropriate permissions

#### Steps

1. **Create ECR Repository**
```bash
aws ecr create-repository --repository-name job-application-builder --region us-east-1
```

2. **Build and Push Docker Image**
```bash
# Get login token
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com

# Build image
docker build --build-arg VITE_API_URL=https://your-domain.com -t job-application-builder .

# Tag image
docker tag job-application-builder:latest YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com/job-application-builder:latest

# Push image
docker push YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com/job-application-builder:latest
```

3. **Create EFS File System (for persistent storage)**
```bash
aws efs create-file-system --region us-east-1 --tags Key=Name,Value=job-application-storage
```

4. **Update Task Definition**
- Replace `YOUR_ACCOUNT_ID`, `YOUR_REGION`, and `YOUR_EFS_ID` in `aws-task-definition.json`
- Create the task definition:
```bash
aws ecs register-task-definition --cli-input-json file://aws-task-definition.json
```

5. **Create ECS Cluster**
```bash
aws ecs create-cluster --cluster-name job-application-cluster --capacity-providers FARGATE
```

6. **Create ECS Service**
```bash
aws ecs create-service \
  --cluster job-application-cluster \
  --service-name job-application-service \
  --task-definition job-application-builder \
  --desired-count 1 \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[subnet-12345],securityGroups=[sg-12345],assignPublicIp=ENABLED}"
```

### 2. AWS Elastic Beanstalk

#### Steps

1. **Create Elastic Beanstalk Application**
```bash
eb init job-application-builder --platform node.js --region us-east-1
```

2. **Configure Environment**
- Copy `aws-deploy.yml` to `.ebextensions/01-app.config`
- Set environment variables in EB console

3. **Deploy**
```bash
eb create production
eb deploy
```

### 3. AWS EC2 with Docker

#### Steps

1. **Launch EC2 Instance**
- Use Amazon Linux 2 AMI
- Install Docker: `sudo yum update -y && sudo yum install docker -y`
- Start Docker: `sudo service docker start`

2. **Deploy Application**
```bash
# Copy docker-compose.yml to EC2
scp docker-compose.yml ec2-user@YOUR_EC2_IP:~/

# SSH to EC2 and run
ssh ec2-user@YOUR_EC2_IP
sudo docker-compose up -d
```

## Environment Configuration

### Required Environment Variables

#### Frontend (Build time)
- `VITE_API_URL`: Your API endpoint URL

#### Backend (Runtime)
- `NODE_ENV`: production
- `PORT`: 3001 (or port required by your service)
- `DB_PATH`: Path to SQLite database file
- `UPLOADS_DIR`: Path to uploads directory
- `FRONTEND_URL`: Your frontend domain (for CORS)

### AWS-Specific Configuration

#### For ECS/Fargate
- Use EFS for persistent storage
- Configure Application Load Balancer
- Set up CloudWatch logging
- Configure security groups

#### Security Considerations
- Use IAM roles instead of access keys
- Enable AWS WAF for web application firewall
- Use HTTPS with ACM certificates
- Configure VPC with private subnets for database

## Database Considerations

### SQLite (Current)
- Suitable for small to medium applications
- Requires persistent storage (EFS for ECS)
- Single instance limitation

### Upgrade to RDS (Recommended for Production)
1. Replace SQLite with PostgreSQL/MySQL
2. Update connection configuration
3. Use AWS RDS for managed database
4. Update environment variables

## File Upload Considerations

### Current: Local Storage
- Files stored in container/EC2 instance
- Use EFS for ECS persistence

### Upgrade to S3 (Recommended)
1. Install AWS SDK: `npm install aws-sdk`
2. Update multer configuration to use S3
3. Configure IAM permissions for S3 access
4. Update file serving logic

## Monitoring and Logging

### CloudWatch Integration
- Container logs automatically sent to CloudWatch
- Set up custom metrics for application monitoring
- Configure alarms for error rates and response times

### Health Checks
- Application includes `/health` endpoint
- Configure load balancer health checks
- Set up ECS health checks for container management

## CI/CD Pipeline

### AWS CodePipeline Setup
1. Create CodeCommit repository or connect GitHub
2. Use provided `buildspec.yml` for CodeBuild
3. Configure CodeDeploy for ECS deployments
4. Set up environment-specific configurations

### GitHub Actions Alternative
```yaml
# .github/workflows/deploy.yml
name: Deploy to AWS
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v1
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
      - name: Build and deploy
        run: |
          # Your deployment commands here
```

## Cost Optimization

### ECS Fargate
- Use Spot instances for non-production
- Configure auto-scaling based on demand
- Monitor CloudWatch metrics for optimization

### Elastic Beanstalk
- Use t3.micro for development
- Configure auto-scaling policies
- Use reserved instances for predictable workloads

## Troubleshooting

### Common Issues
1. **Container not starting**: Check CloudWatch logs
2. **Database connection errors**: Verify EFS mount and permissions
3. **File upload issues**: Check directory permissions and storage limits
4. **CORS errors**: Verify FRONTEND_URL environment variable

### Debugging Commands
```bash
# Check ECS service status
aws ecs describe-services --cluster job-application-cluster --services job-application-service

# View container logs
aws logs get-log-events --log-group-name /ecs/job-application-builder --log-stream-name YOUR_STREAM_NAME

# Check task definition
aws ecs describe-task-definition --task-definition job-application-builder
```
