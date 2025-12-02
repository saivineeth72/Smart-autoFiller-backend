# Multi-stage build for production optimization
FROM node:18-alpine AS builder

# Install system dependencies for PDF and DOCX parsing
RUN apk add --no-cache \
    poppler-utils \
    libreoffice \
    && rm -rf /var/cache/apk/*

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy source code
COPY server/ ./server/

# Production stage
FROM node:18-alpine AS production

# Install system dependencies for PDF and DOCX parsing
RUN apk add --no-cache \
    poppler-utils \
    libreoffice \
    && rm -rf /var/cache/apk/*

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodeuser -u 1001

# Set working directory
WORKDIR /app

# Copy built application
COPY --from=builder --chown=nodeuser:nodejs /app ./

# Create uploads directory with proper permissions
RUN mkdir -p server/uploads && \
    chown -R nodeuser:nodejs server/uploads && \
    chmod 755 server/uploads

# Switch to non-root user
USER nodeuser

# Expose port (match with task definition)
EXPOSE 3002

# Health check will be handled by ECS

# Start application
CMD ["node", "server/enhanced-server.js"]