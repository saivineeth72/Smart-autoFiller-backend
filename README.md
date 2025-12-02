# Job Application Builder

A modern, full-stack web application for managing job applications. Users can upload their information, submit job post URLs, and track their application progress. Built with React, TypeScript, and Express, designed for AWS deployment.

## Features

### User Management
- ✅ User profile creation with comprehensive information
- ✅ Resume upload (PDF, DOC, DOCX)
- ✅ Skills management with dynamic add/remove
- ✅ Professional links (LinkedIn, Portfolio)
- ✅ Experience and education tracking
- ✅ Cover letter template storage

### Job Application Tracking
- ✅ Add job posting URLs with company and position details
- ✅ Track application status (Pending, Applied, Rejected, Interview)
- ✅ Add notes for each application
- ✅ Dashboard with statistics and recent applications
- ✅ Professional, responsive UI

### Technical Features
- ✅ Full-stack TypeScript application
- ✅ Form validation and error handling
- ✅ File upload with validation
- ✅ SQLite database with proper schema
- ✅ RESTful API design
- ✅ Responsive, modern UI with Tailwind CSS
- ✅ AWS-ready deployment configuration

## Technology Stack

### Frontend
- **React 18** with TypeScript
- **Vite** for fast development and building
- **React Router** for navigation
- **React Hook Form** for form management
- **Tailwind CSS** for styling
- **Lucide React** for icons
- **Axios** for API communication

### Backend
- **Node.js** with Express
- **SQLite** database
- **Multer** for file uploads
- **CORS** for cross-origin requests
- **TypeScript** support

### Deployment
- **Docker** containerization
- **AWS ECS/Fargate** ready
- **Elastic Beanstalk** compatible
- **CI/CD** pipeline configuration
- **Health checks** and monitoring

## Quick Start

### Prerequisites
- Node.js 18 or higher
- npm or yarn

### Development Setup

1. **Clone and install dependencies**
```bash
git clone <repository-url>
cd Autofill_frontend
npm install
```

2. **Start development servers**
```bash
# Terminal 1 - Start backend
npm run server

# Terminal 2 - Start frontend
npm run dev
```

3. **Access the application**
- Frontend: http://localhost:3000
- Backend API: http://localhost:3001
- Health check: http://localhost:3001/health

### Production Setup

1. **Using Docker**
```bash
docker-compose up -d
```

2. **Manual setup**
```bash
npm run build
npm run server
```

## Project Structure

```
Autofill_frontend/
├── src/                          # Frontend source code
│   ├── components/              # React components
│   │   ├── Header.tsx          # Navigation header
│   │   ├── UserInfoForm.tsx    # User profile form
│   │   ├── JobUrlsForm.tsx     # Job URLs submission form
│   │   └── Dashboard.tsx       # Main dashboard
│   ├── services/               # API services
│   │   └── api.ts             # API client configuration
│   ├── App.tsx                # Main application component
│   ├── main.tsx               # Application entry point
│   └── index.css              # Global styles
├── server/                     # Backend source code
│   └── index.js               # Express server
├── docker-compose.yml         # Local Docker setup
├── Dockerfile                 # Production Docker image
├── buildspec.yml             # AWS CodeBuild configuration
├── aws-task-definition.json  # ECS task definition
├── AWS_DEPLOYMENT.md         # Detailed deployment guide
└── package.json              # Dependencies and scripts
```

## API Endpoints

### User Management
- `POST /api/users` - Create user profile
- `GET /api/users/:userId` - Get user information

### Job Applications
- `POST /api/job-urls` - Submit job URLs
- `GET /api/job-urls/:userId` - Get user's job applications
- `PATCH /api/job-urls/:jobId` - Update job status

### Admin (Optional)
- `GET /api/admin/users` - List all users
- `GET /api/admin/job-urls` - List all job applications

### System
- `GET /health` - Health check endpoint

## Environment Variables

Create a `.env` file based on `env.example`:

### Frontend (Build time)
```env
VITE_API_URL=http://localhost:3001
```

### Backend (Runtime)
```env
NODE_ENV=development
PORT=3001
DB_PATH=./server/database.sqlite
UPLOADS_DIR=./server/uploads
FRONTEND_URL=http://localhost:3000
```

## AWS Deployment

This application is designed for AWS deployment with multiple options:

### 1. ECS with Fargate (Recommended)
- Fully managed container service
- Auto-scaling capabilities
- Integrated with Application Load Balancer
- See `AWS_DEPLOYMENT.md` for detailed steps

### 2. Elastic Beanstalk
- Simple deployment process
- Automatic capacity provisioning
- Built-in monitoring

### 3. EC2 with Docker
- Full control over infrastructure
- Cost-effective for small applications

### Key AWS Features
- **EFS Integration**: Persistent file storage for uploads
- **CloudWatch Logging**: Centralized log management
- **Health Checks**: Built-in health monitoring
- **Security Groups**: Network-level security
- **IAM Roles**: Secure service authentication

## Database Schema

### Users Table
```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  firstName TEXT NOT NULL,
  lastName TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL,
  skills TEXT,
  experience TEXT,
  education TEXT,
  coverLetter TEXT,
  linkedin TEXT,
  portfolio TEXT,
  resumePath TEXT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Job URLs Table
```sql
CREATE TABLE job_urls (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  url TEXT NOT NULL,
  company TEXT NOT NULL,
  position TEXT NOT NULL,
  notes TEXT,
  status TEXT DEFAULT 'pending',
  dateAdded DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (userId) REFERENCES users (id)
);
```

## Security Features

- **File Upload Validation**: Only PDF, DOC, DOCX files allowed
- **File Size Limits**: 10MB maximum file size
- **CORS Configuration**: Configurable allowed origins
- **Input Validation**: Server-side validation for all inputs
- **Non-root Docker User**: Security-focused container setup
- **Health Checks**: Application and container health monitoring

## Production Considerations

### Database Migration
For production use, consider migrating to:
- **AWS RDS**: Managed PostgreSQL or MySQL
- **DynamoDB**: NoSQL for specific use cases

### File Storage Upgrade
- **AWS S3**: Scalable file storage
- **CloudFront**: CDN for file delivery

### Monitoring and Logging
- **CloudWatch**: Application and infrastructure monitoring
- **AWS X-Ray**: Distributed tracing
- **Custom Metrics**: Application-specific monitoring

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

This project is licensed under the MIT License.

## Support

For deployment questions, see `AWS_DEPLOYMENT.md` for detailed instructions.
For issues, please create a GitHub issue with detailed information.
