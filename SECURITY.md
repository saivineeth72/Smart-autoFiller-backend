# Security Guide

This document outlines security best practices for the Job Application Builder project.

## 🔐 Sensitive Information

The following types of information should NEVER be committed to git:

- **API Keys**: OpenAI, Google, or any third-party service keys
- **Database Credentials**: Passwords, connection strings
- **JWT Secrets**: Signing keys for authentication
- **Private Keys**: SSL certificates, SSH keys
- **Environment Files**: `.env` files with real values

## 🛡️ Security Best Practices

### 1. Environment Variables
Use environment variables for all sensitive configuration:

```bash
# Never hardcode these values
export OPENAI_API_KEY="your-actual-key"
export JWT_SECRET="your-actual-secret"
export DB_PASSWORD="your-actual-password"
```

### 2. .gitignore Configuration
Ensure sensitive files are excluded:

```gitignore
.env
*.sqlite
*.key
*.pem
secrets/
```

### 3. Production Deployment
- Use AWS Secrets Manager for production secrets
- Configure IAM roles with minimal permissions
- Enable CloudTrail logging
- Use VPC security groups

## 🚫 What NOT to Do

```bash
# ❌ NEVER do this
const apiKey = "sk-your-actual-key";
const dbPassword = "password123";
```

## ✅ What TO Do

```bash
# ✅ Use environment variables
const apiKey = process.env.OPENAI_API_KEY;
const dbPassword = process.env.DB_PASSWORD;
```

## 🔍 Pre-commit Security Check

Before committing, ensure:
1. No hardcoded credentials in any files
2. No `.env` files are included
3. No database files are committed
4. All sensitive values are in environment variables

## ��️ Security Tools

- Use pre-commit hooks to catch sensitive data
- Install security scanning tools
- Regular security audits
- Monitor for exposed credentials

## 🚨 If You Accidentally Commit Secrets

1. **Immediately revoke** the exposed credentials
2. **Rotate** all affected keys and passwords
3. **Remove** the commit from git history
4. **Notify** your security team
5. **Audit** for any unauthorized access

## 📚 Additional Resources

- [OWASP Security Guidelines](https://owasp.org/)
- [GitHub Security Best Practices](https://docs.github.com/en/github/security)
- [Node.js Security Best Practices](https://nodejs.org/en/docs/guides/security/)

---

**Remember**: Security is everyone's responsibility. When in doubt, ask before committing!
