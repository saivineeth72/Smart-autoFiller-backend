# Job Application Builder Backend

A secure, production-ready backend API for building job applications with AI assistance.

## 🚀 Features

- **Resume Parsing**: Extract and analyze resume content
- **AI-Powered Generation**: Create job applications using OpenAI
- **Secure File Handling**: Safe upload and storage of documents
- **JWT Authentication**: Secure user authentication system
- **Database Support**: PostgreSQL with proper migrations
- **Production Ready**: AWS deployment configuration included

## ��️ Security Features

- Environment variable configuration
- JWT token authentication
- Secure file upload handling
- Database credential protection
- AWS Secrets Manager integration

## 📋 Prerequisites

- Node.js 16+
- PostgreSQL database
- OpenAI API key
- AWS account (for production deployment)

## �� Quick Start

1. **Clone the repository**
   ```bash
   git clone https://github.com/saivineeth72/Smart-autoFiller-backend.git
   cd Smart-autoFiller-backend
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Start the server**
   ```bash
   npm run dev
   ```

## 🔧 Configuration

Create a `.env` file with the following variables:

```env
NODE_ENV=development
PORT=3002
JWT_SECRET=your-super-secure-jwt-secret
OPENAI_API_KEY=your-openai-api-key
DB_HOST=localhost
DB_PORT=5432
DB_NAME=job_application_builder
DB_USER=postgres
DB_PASSWORD=your-secure-password
```

## �� Documentation

- [Security Guide](SECURITY.md) - Security best practices
- [Deployment Guide](deployment/README.md) - Production deployment
- [API Documentation](API.md) - API endpoints and usage

## 🚀 Deployment

See [deployment/README.md](deployment/README.md) for detailed AWS deployment instructions.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

MIT License - see [LICENSE](LICENSE) file for details.

## 🆘 Support

For support and questions, please open an issue on GitHub.
