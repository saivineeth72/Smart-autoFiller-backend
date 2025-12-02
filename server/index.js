const express = require('express')
const cors = require('cors')
const multer = require('multer')
const sqlite3 = require('sqlite3').verbose()
const path = require('path')
const fs = require('fs')

const app = express()
const PORT = process.env.PORT || 3001

// AWS-friendly configuration
const isDev = process.env.NODE_ENV !== 'production'
const dbPath = process.env.DB_PATH || path.join(__dirname, 'database.sqlite')
const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, 'uploads')

// Ensure uploads directory exists
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true })
}

// Middleware
app.use(cors({
  origin: function (origin, callback) {
    const allowedOrigins = [
      'https://d1eqip28iq00w9.cloudfront.net',  // Your CloudFront domain
      'http://job-app-builder-frontend-prod.s3-website-us-west-1.amazonaws.com',  // Your S3 frontend
      'http://localhost:3000',  // For development
      'chrome-extension://*'
    ];
    
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}))
app.use(express.json({ limit: '50mb' }))
app.use(express.urlencoded({ extended: true, limit: '50mb' }))

// Serve uploaded files
app.use('/uploads', express.static(uploadsDir))

// Configure multer for file uploads (AWS S3 ready)
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir)
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname))
  }
})

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['.pdf', '.doc', '.docx']
    const ext = path.extname(file.originalname).toLowerCase()
    if (allowedTypes.includes(ext)) {
      cb(null, true)
    } else {
      cb(new Error('Only PDF, DOC, and DOCX files are allowed'))
    }
  }
})

// Initialize SQLite database
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err.message)
  } else {
    console.log('Connected to the SQLite database.')
    initializeDatabase()
  }
})

function initializeDatabase() {
  // Create users table
  db.run(`CREATE TABLE IF NOT EXISTS users (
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
  )`)

  // Create job_urls table
  db.run(`CREATE TABLE IF NOT EXISTS job_urls (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    url TEXT NOT NULL,
    company TEXT NOT NULL,
    position TEXT NOT NULL,
    notes TEXT,
    status TEXT DEFAULT 'pending',
    dateAdded DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (userId) REFERENCES users (id)
  )`)
}

// Health check endpoint for AWS load balancer
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', timestamp: new Date().toISOString() })
})

// API Routes

// Submit user information
app.post('/api/users', upload.single('resume'), (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phone,
      skills,
      experience,
      education,
      coverLetter,
      linkedin,
      portfolio
    } = req.body

    const userId = Date.now().toString()
    const resumePath = req.file ? req.file.filename : null

    const stmt = db.prepare(`INSERT INTO users 
      (id, firstName, lastName, email, phone, skills, experience, education, coverLetter, linkedin, portfolio, resumePath)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

    stmt.run([
      userId,
      firstName,
      lastName,
      email,
      phone,
      skills,
      experience || '',
      education || '',
      coverLetter || '',
      linkedin || '',
      portfolio || '',
      resumePath
    ], function(err) {
      if (err) {
        console.error('Error inserting user:', err.message)
        res.status(500).json({ error: 'Failed to create user' })
      } else {
        res.status(201).json({ id: userId, message: 'User created successfully' })
      }
    })

    stmt.finalize()
  } catch (error) {
    console.error('Error in user creation:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Submit job URLs
app.post('/api/job-urls', (req, res) => {
  try {
    const { jobUrls, userId } = req.body

    if (!jobUrls || !Array.isArray(jobUrls) || jobUrls.length === 0) {
      return res.status(400).json({ error: 'Job URLs array is required' })
    }

    const stmt = db.prepare(`INSERT INTO job_urls 
      (id, userId, url, company, position, notes, status, dateAdded)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)

    // Insert all job URLs in a transaction
    db.serialize(() => {
      db.run('BEGIN TRANSACTION')
      
      jobUrls.forEach(job => {
        stmt.run([
          job.id,
          userId,
          job.url,
          job.company,
          job.position,
          job.notes || '',
          job.status || 'pending',
          job.dateAdded
        ])
      })
      
      db.run('COMMIT', (err) => {
        if (err) {
          console.error('Error inserting job URLs:', err.message)
          res.status(500).json({ error: 'Failed to save job URLs' })
        } else {
          res.status(201).json({ message: 'Job URLs saved successfully' })
        }
      })
    })

    stmt.finalize()
  } catch (error) {
    console.error('Error in job URLs submission:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Get user information
app.get('/api/users/:userId', (req, res) => {
  const { userId } = req.params

  db.get('SELECT * FROM users WHERE id = ?', [userId], (err, row) => {
    if (err) {
      console.error('Error fetching user:', err.message)
      res.status(500).json({ error: 'Failed to fetch user' })
    } else if (!row) {
      res.status(404).json({ error: 'User not found' })
    } else {
      // Parse skills back to array
      const user = {
        ...row,
        skills: row.skills ? JSON.parse(row.skills) : []
      }
      res.json(user)
    }
  })
})

// Get job URLs for user
app.get('/api/job-urls/:userId', (req, res) => {
  const { userId } = req.params

  db.all('SELECT * FROM job_urls WHERE userId = ? ORDER BY dateAdded DESC', [userId], (err, rows) => {
    if (err) {
      console.error('Error fetching job URLs:', err.message)
      res.status(500).json({ error: 'Failed to fetch job URLs' })
    } else {
      res.json(rows)
    }
  })
})

// Update job status
app.patch('/api/job-urls/:jobId', (req, res) => {
  const { jobId } = req.params
  const { status } = req.body

  const validStatuses = ['pending', 'applied', 'rejected', 'interview']
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' })
  }

  db.run('UPDATE job_urls SET status = ? WHERE id = ?', [status, jobId], function(err) {
    if (err) {
      console.error('Error updating job status:', err.message)
      res.status(500).json({ error: 'Failed to update job status' })
    } else if (this.changes === 0) {
      res.status(404).json({ error: 'Job not found' })
    } else {
      res.json({ message: 'Job status updated successfully' })
    }
  })
})

// Get all users (admin endpoint)
app.get('/api/admin/users', (req, res) => {
  db.all('SELECT id, firstName, lastName, email, createdAt FROM users ORDER BY createdAt DESC', (err, rows) => {
    if (err) {
      console.error('Error fetching users:', err.message)
      res.status(500).json({ error: 'Failed to fetch users' })
    } else {
      res.json(rows)
    }
  })
})

// Get all job URLs (admin endpoint)
app.get('/api/admin/job-urls', (req, res) => {
  db.all(`SELECT ju.*, u.firstName, u.lastName, u.email 
          FROM job_urls ju 
          JOIN users u ON ju.userId = u.id 
          ORDER BY ju.dateAdded DESC`, (err, rows) => {
    if (err) {
      console.error('Error fetching job URLs:', err.message)
      res.status(500).json({ error: 'Failed to fetch job URLs' })
    } else {
      res.json(rows)
    }
  })
})

// Error handling middleware
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File size too large' })
    }
  }
  console.error('Unhandled error:', error)
  res.status(500).json({ error: 'Internal server error' })
})

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Endpoint not found' })
})

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down gracefully...')
  db.close((err) => {
    if (err) {
      console.error('Error closing database:', err.message)
    } else {
      console.log('Database connection closed.')
    }
    process.exit(0)
  })
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`)
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`)
  console.log(`Database: ${dbPath}`)
  console.log(`Uploads directory: ${uploadsDir}`)
})
