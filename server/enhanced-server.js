require('dotenv').config()

const express = require('express')
const cors = require('cors')
const multer = require('multer')
const DatabaseManager = require('./config/database')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const path = require('path')
const fs = require('fs')
const pdfParse = require('pdf-parse')
const mammoth = require('mammoth')
const OpenAI = require('openai')
const AWS = require('aws-sdk')

// IP update functionality removed - handled manually

const app = express()
const PORT = process.env.PORT || 3002

// Configuration
const isDev = process.env.NODE_ENV !== 'production'
const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, 'uploads')
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production'
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'your-openai-api-key-here'

// AWS S3 Configuration
const AWS_REGION = process.env.AWS_REGION || 'us-east-1'
const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME || 'job-app-builder-resumes'

// Initialize AWS S3
const s3 = new AWS.S3({
  region: AWS_REGION,
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
})

// Safe S3 config logging (no secrets)
console.log('S3 runtime config:', {
  region: AWS_REGION,
  bucket: S3_BUCKET_NAME,
  hasAccessKeyId: !!process.env.AWS_ACCESS_KEY_ID,
  hasSecretAccessKey: !!process.env.AWS_SECRET_ACCESS_KEY
})

// Initialize database
const dbManager = DatabaseManager

// Initialize OpenAI
const openai = new OpenAI({
  apiKey: OPENAI_API_KEY
})

// Ensure uploads directory exists (for temporary processing)
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true })
}

// S3 Upload Function
async function uploadToS3(file, userId) {
  try {
    console.log('S3 upload start:', {
      userId,
      originalname: file && file.originalname,
      mimetype: file && file.mimetype,
      size: file && file.size,
      tempPath: file && file.path,
      region: AWS_REGION,
      bucket: S3_BUCKET_NAME
    })

    if (!file || !file.path) {
      throw new Error('uploadToS3 called without a valid file/path')
    }

    const exists = fs.existsSync(file.path)
    if (!exists) {
      throw new Error(`Temporary upload file not found at path: ${file.path}`)
    }

    const fileContent = fs.readFileSync(file.path)
    const key = `resumes/${userId}/${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`
    
    const uploadParams = {
      Bucket: S3_BUCKET_NAME,
      Key: key,
      Body: fileContent,
      ContentType: file.mimetype,
      Metadata: {
        originalName: file.originalname,
        userId: userId.toString(),
        uploadedAt: new Date().toISOString()
      }
    }

    const result = await s3.upload(uploadParams).promise()

    console.log('S3 upload success:', {
      bucket: result.Bucket,
      key: result.Key,
      location: result.Location,
      etag: result.ETag
    })
    return {
      key: result.Key,
      url: result.Location,
      bucket: result.Bucket
    }
  } catch (error) {
    console.error('S3 upload error:', {
      name: error && error.name,
      code: error && error.code,
      message: error && error.message,
      stack: error && error.stack
    })
    throw new Error('Failed to upload file to S3')
  }
}

// S3 Download Function (for parsing)
async function downloadFromS3(key) {
  try {
    const params = {
      Bucket: S3_BUCKET_NAME,
      Key: key
    }
    
    const result = await s3.getObject(params).promise()
    return result.Body
  } catch (error) {
    console.error('S3 download error:', error)
    throw new Error('Failed to download file from S3')
  }
}

// S3 Delete Function
async function deleteFromS3(key) {
  try {
    const params = {
      Bucket: S3_BUCKET_NAME,
      Key: key
    }
    
    await s3.deleteObject(params).promise()
    return true
  } catch (error) {
    console.error('S3 delete error:', error)
    return false
  }
}

// Middleware
app.use(cors({
  origin: function (origin, callback) {
    console.log('CHROME EXTENSION CORS ENABLED - NEW CODE RUNNING!');
    console.log('CORS origin check:', origin);
    const allowedOrigins = [
      'https://d1eqip28iq00w9.cloudfront.net',  // Your CloudFront domain
      'http://job-app-builder-frontend-prod.s3-website-us-west-1.amazonaws.com',  // Your S3 frontend
      'http://localhost:3000'  // For development
    ];
    
    // Allow Chrome extensions (chrome-extension://<id>)
    if (origin && origin.startsWith('chrome-extension://')) {
      console.log('✅ CHROME EXTENSION ORIGIN ALLOWED:', origin);
      callback(null, true);
      return;
    }
    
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

// Additional CORS middleware to ensure headers are always set
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowedOrigins = [
    'https://d1eqip28iq00w9.cloudfront.net',
    'http://job-app-builder-frontend-prod.s3-website-us-west-1.amazonaws.com',
    'http://localhost:3000'
  ];
  
  // Handle Chrome extensions
  if (origin && origin.startsWith('chrome-extension://')) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  } else if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  
  next();
});
app.use(express.json({ limit: '50mb' }))
app.use(express.urlencoded({ extended: true, limit: '50mb' }))

// Serve uploaded files with S3 fallback
app.use('/uploads', async (req, res, next) => {
  try {
    // Extract filename from path
    const filename = req.path.substring(1) // Remove leading slash
    
    // Check if this is a resume file by looking up in database
    const resume = await dbManager.get('SELECT filePath FROM resumes WHERE filePath = $1', [filename])
    
    if (resume && resume.filePath && resume.filePath.startsWith('resumes/')) {
      // This is an S3 file, redirect to S3
      const s3Url = `https://${S3_BUCKET_NAME}.s3.${AWS_REGION}.amazonaws.com/${resume.filePath}`
      return res.redirect(s3Url)
    } else {
      // This is a local file, serve normally
      next()
    }
  } catch (error) {
    console.error('Error handling upload route:', error)
    // Fall back to local file serving
    next()
  }
})

// Serve local files (fallback for non-resume files)
app.use('/uploads', express.static(uploadsDir))

// Configure multer for file uploads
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

// Authentication middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization']
  const token = authHeader && authHeader.split(' ')[1]

  if (!token) {
    return res.status(401).json({ error: 'Access token required' })
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' })
    }
    req.user = user
    next()
  })
}

// Health check endpoint
app.get('/health', (req, res) => {
  const databaseType = process.env.USE_POSTGRES === 'true' ? 'RDS PostgreSQL' : 'SQLite'
  res.status(200).json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    database: databaseType
  })
})

// Backend IP configuration endpoint - simplified
app.get('/api/config/backend-ip', (req, res) => {
  const backendIP = process.env.CURRENT_BACKEND_IP || 'manually-configured'
  res.status(200).json({ 
    backendIP,
    timestamp: new Date().toISOString(),
    source: 'environment'
  })
})

// Manual IP update endpoint removed - handled manually via AWS console

// ==================== RESUME PARSING UTILITIES ====================

// OpenAI-based resume parsing functions
async function parseResumeFile(filePath, fileName) {
  try {
    console.log(`=== RESUME PARSING START ===`)
    console.log(`File path: ${filePath}`)
    console.log(`File name: ${fileName}`)
    console.log(`File exists: ${fs.existsSync(filePath)}`)
    console.log(`File stats:`, fs.statSync(filePath))
    
    const fileExtension = path.extname(fileName).toLowerCase()
    let extractedText = ''

    if (fileExtension === '.pdf') {
      console.log('Processing PDF file...')
      const dataBuffer = fs.readFileSync(filePath)
      console.log(`PDF buffer size: ${dataBuffer.length} bytes`)
      const data = await pdfParse(dataBuffer)
      extractedText = data.text
      console.log(`PDF text extracted: ${extractedText.length} characters`)
    } else if (fileExtension === '.docx') {
      console.log('Processing DOCX file...')
      const result = await mammoth.extractRawText({ path: filePath })
      extractedText = result.value
      console.log(`DOCX text extracted: ${extractedText.length} characters`)
    } else {
      throw new Error('Unsupported file format. Please upload PDF or DOCX files.')
    }

    console.log(`=== RESUME PARSING SUCCESS ===`)
    return await parseResumeWithEnhancedOpenAI(extractedText)
  } catch (error) {
    console.error('=== RESUME PARSING ERROR ===')
    console.error('Error parsing resume file:', error)
    console.error('Error stack:', error.stack)
    console.error('File path:', filePath)
    console.error('File name:', fileName)
    throw error
  }
}

// Enhanced single-request OpenAI parsing with comprehensive extraction
async function parseResumeWithEnhancedOpenAI(resumeText) {
  try {
    console.log('Starting enhanced OpenAI parsing with comprehensive single request...')
    console.log(`Resume text length: ${resumeText.length} characters`)
    console.log('Resume text preview:', resumeText.substring(0, 3000) + '...')
    
    const systemPrompt = `You are an expert resume parsing assistant. Analyze the resume text comprehensively and extract ALL information with high accuracy. Return only valid JSON.`
    
    const userPrompt = `
Analyze the following resume text and extract ALL information in the exact JSON format below:

Resume Text:
"""
${resumeText}
"""

Extract and return this exact JSON structure:
{
  "firstName": "string - person's first name",
  "lastName": "string - person's last name",
  "email": "string - email address",
  "phone": "string - phone number (clean format)",
  "linkedin": "string - LinkedIn profile URL (include https://)",
  "address1": "string - street address",
  "city": "string - city name",
  "state": "string - state (2-letter code if US)",
  "postal": "string - zip/postal code",
  "skills": ["array", "of", "technical", "skills", "technologies", "tools"],
  "workExperiences": [
    {
      "jobTitle": "string - job title/position",
      "company": "string - company name",
      "location": "string - job location (city, state)",
      "currentPosition": boolean,
      "startMonth": "string - MM format (01-12) or empty",
      "startYear": "string - YYYY format",
      "endMonth": "string - MM format (01-12) or empty if current",
      "endYear": "string - YYYY format or empty if current",
      "description": "string - key responsibilities and achievements"
    }
  ],
  "educations": [
    {
      "school": "string - school/university name",
      "degree": "string - degree type Choose from options (Bachelor's/ Bachelor of Science/ B.S., Master's/ Master of Science/ M.S., High School Diploma, etc.)",
      "fieldOfStudy": "string - major/field of study",
      "startMonth": "string - MM format or empty",
      "startYear": "string - YYYY format",
      "endMonth": "string - MM format or empty",
      "endYear": "string - YYYY format"
    }
  ]
}

CRITICAL INSTRUCTIONS:
1. Extract ALL work experiences - if multiple jobs exist, include every single one
2. Extract ALL education entries - degrees, certifications, courses, bootcamps
3. For current positions: currentPosition = true, endYear = empty
4. Skills: Extract technical skills, programming languages, tools, frameworks, certifications
5. Parse dates carefully - convert to MM/YYYY format when possible
6. Use empty strings for missing fields, never null or undefined
7. Return ONLY the JSON object, no markdown formatting or explanations
8. Be thorough - don't miss any work experience or education entries
`

    console.log('=== ENHANCED SINGLE REQUEST ===')
    console.log('Sending comprehensive extraction request to OpenAI...')
    console.log('===================================')

    const response = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0.1,
      max_tokens: 3000
    })

    const rawResponse = response.choices[0].message.content.trim()
    console.log('=== ENHANCED SINGLE RESPONSE ===')
    console.log('OpenAI Response:', rawResponse)
    console.log('================================')

    // Parse and validate the response
    const parsedData = JSON.parse(rawResponse)
    
    // Clean and validate the data
    const cleanedData = {
      firstName: parsedData.firstName || '',
      lastName: parsedData.lastName || '',
      email: parsedData.email || '',
      phone: parsedData.phone || '',
      linkedin: parsedData.linkedin || '',
      address1: parsedData.address1 || '',
      city: parsedData.city || '',
      state: parsedData.state || '',
      postal: parsedData.postal || '',
      skills: Array.isArray(parsedData.skills) ? parsedData.skills : [],
      workExperiences: Array.isArray(parsedData.workExperiences) ? parsedData.workExperiences.map(exp => ({
        jobTitle: exp.jobTitle || '',
        company: exp.company || '',
        location: exp.location || '',
        currentPosition: !!exp.currentPosition,
        startMonth: exp.startMonth || '',
        startYear: exp.startYear || '',
        endMonth: exp.endMonth || '',
        endYear: exp.endYear || '',
        description: exp.description || ''
      })) : [],
      educations: Array.isArray(parsedData.educations) ? parsedData.educations.map(edu => ({
        school: edu.school || '',
        degree: edu.degree || '',
        fieldOfStudy: edu.fieldOfStudy || '',
        startMonth: edu.startMonth || '',
        startYear: edu.startYear || '',
        endMonth: edu.endMonth || '',
        endYear: edu.endYear || ''
      })) : []
    }

    console.log(`Enhanced extraction completed: ${cleanedData.workExperiences.length} work experiences, ${cleanedData.educations.length} education entries`)
    
    return cleanedData
  } catch (error) {
    console.error('Error in enhanced OpenAI parsing:', error)
    throw new Error(`Failed to parse resume with enhanced AI: ${error.message}`)
  }
}



// Separate OpenAI parsing functions for better efficiency and accuracy
async function extractPersonalInfo(resumeText) {
  try {
    const prompt = `
Analyze the following resume text and extract ONLY personal/contact information. Return valid JSON only.

Resume Text:
"""
${resumeText}
"""

Extract and return this exact JSON structure:
{
  "firstName": "string - person's first name",
  "lastName": "string - person's last name", 
  "email": "string - email address",
  "phone": "string - phone number (clean format)",
  "linkedin": "string - LinkedIn profile URL (include https://)",
  "address1": "string - street address",
  "city": "string - city name",
  "state": "string - state (2-letter code if US)",
  "postal": "string - zip/postal code",
  "skills": ["array", "of", "technical", "skills", "technologies", "programming languages"]
}

Rules:
- Return only JSON, no markdown or explanation
- Use empty strings for missing fields
- Extract ALL skills as individual items (e.g., ["JavaScript", "React", "Node.js", "Python", "AWS"])
- Focus on technical skills, programming languages, tools, frameworks, certifications
- If no skills found, return empty array: "skills": []
`;

    console.log('=== PERSONAL INFO EXTRACTION REQUEST ===')
    console.log('Sending to OpenAI:', {
      model: "gpt-4",
      temperature: 0.1,
      max_tokens: 800,
      messages: [
        { role: "system", content: "Extract personal information and skills from resume. Return only valid JSON." },
        { role: "user", content: prompt.substring(0, 5000) + '...' }
      ]
    })
    console.log('=========================================')

    const response = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: "Extract personal information and skills from resume. Return only valid JSON." },
        { role: "user", content: prompt }
      ],
      temperature: 0.1,
      max_tokens: 800
    })

    const rawResponse = response.choices[0].message.content.trim()
    console.log('=== PERSONAL INFO EXTRACTION RESPONSE ===')
    console.log('OpenAI Response:', rawResponse)
    console.log('==========================================')

    return JSON.parse(rawResponse)
  } catch (error) {
    console.error('Error extracting personal info:', error)
    throw new Error(`Failed to extract personal information: ${error.message}`)
  }
}

async function extractWorkExperience(resumeText) {
  try {
    const prompt = `
Analyze the following resume text and extract ONLY work experience information. Return valid JSON only.

Resume Text:
"""
${resumeText}
"""

Extract and return this exact JSON structure (include ALL jobs found):
{
  "workExperiences": [
    {
      "jobTitle": "string - job title/position",
      "company": "string - company name",
      "location": "string - job location (city, state)",
      "currentPosition": boolean,
      "startMonth": "string - MM format (01-12) or empty",
      "startYear": "string - YYYY format",
      "endMonth": "string - MM format (01-12) or empty if current",
      "endYear": "string - YYYY format or empty if current",
      "description": "string - key responsibilities and achievements"
    }
  ]
}

IMPORTANT: If person has multiple jobs (Senior Developer at Google, Software Engineer at Microsoft, etc.), 
include ALL of them as separate objects in the workExperiences array.

Rules:
- Return only JSON, no markdown
- EXTRACT ALL work experiences found in the resume (multiple jobs if present)
- For current positions: currentPosition = true, endYear = empty
- Extract dates carefully (month/year when available)
- Include key responsibilities and achievements in description
- Order by most recent first
- If no work experience found, return empty array: {"workExperiences": []}
`;

    console.log('=== WORK EXPERIENCE EXTRACTION REQUEST ===')
    console.log('Sending to OpenAI:', {
      model: "gpt-4",
      temperature: 0.1,
      max_tokens: 1200,
      messages: [
        { role: "system", content: "Extract work experience from resume. Return only valid JSON." },
        { role: "user", content: prompt.substring(0, 5000) + '...' }
      ]
    })
    console.log('===========================================')

    const response = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: "Extract work experience from resume. Return only valid JSON." },
        { role: "user", content: prompt }
      ],
      temperature: 0.1,
      max_tokens: 1200
    })

    const rawResponse = response.choices[0].message.content.trim()
    console.log('=== WORK EXPERIENCE EXTRACTION RESPONSE ===')
    console.log('OpenAI Response:', rawResponse)
    console.log('============================================')

    return JSON.parse(rawResponse)
  } catch (error) {
    console.error('Error extracting work experience:', error)
    throw new Error(`Failed to extract work experience: ${error.message}`)
  }
}

async function extractEducation(resumeText) {
  try {
    const prompt = `
Analyze the following resume text and extract ONLY education information. Return valid JSON only.

Resume Text:
"""
${resumeText}
"""

Extract and return this exact JSON structure (include ALL education entries found):
{
  "educations": [
    {
      "school": "string - school/university name",
      "degree": "string - degree type (Bachelor's, Master's, PhD, etc.)",
      "fieldOfStudy": "string - major/field of study",
      "startMonth": "string - MM format or empty",
      "startYear": "string - YYYY format",
      "endMonth": "string - MM format or empty",
      "endYear": "string - YYYY format"
    }
  ]
}

IMPORTANT: If person has multiple education entries (Bachelor's from University A, Master's from University B, 
certifications, bootcamps, etc.), include ALL of them as separate objects in the educations array.

Rules:
- Return only JSON, no markdown
- EXTRACT ALL education entries found (multiple degrees, certifications, courses)
- Extract graduation dates when available
- Include certifications and relevant coursework as separate education entries
- Order by most recent first
- Use empty strings for missing date information
- If no education found, return empty array: {"educations": []}
`;

    console.log('=== EDUCATION EXTRACTION REQUEST ===')
    console.log('Sending to OpenAI:', {
      model: "gpt-4",
      temperature: 0.1,
      max_tokens: 800,
      messages: [
        { role: "system", content: "Extract education information from resume. Return only valid JSON." },
        { role: "user", content: prompt.substring(0, 500) + '...' }
      ]
    })
    console.log('=====================================')

    const response = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: "Extract education information from resume. Return only valid JSON." },
        { role: "user", content: prompt }
      ],
      temperature: 0.1,
      max_tokens: 800
    })

    const rawResponse = response.choices[0].message.content.trim()
    console.log('=== EDUCATION EXTRACTION RESPONSE ===')
    console.log('OpenAI Response:', rawResponse)
    console.log('======================================')

    return JSON.parse(rawResponse)
  } catch (error) {
    console.error('Error extracting education:', error)
    throw new Error(`Failed to extract education: ${error.message}`)
  }
}



// ==================== AUTHENTICATION ROUTES ====================

// Register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { firstName, lastName, email, password, phone } = req.body

    // Validate input
    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({ error: 'All required fields must be provided' })
    }

    try {
      // Check if user already exists
      const existingUser = await dbManager.get('SELECT id FROM users WHERE email = $1', [email])
      
      if (existingUser) {
        return res.status(400).json({ error: 'User with this email already exists' })
      }

      // Hash password
      const saltRounds = 12
      const hashedPassword = await bcrypt.hash(password, saltRounds)
      
      const userId = Date.now().toString() + '-' + Math.random().toString(36).substr(2, 9)

      // Insert user
      await dbManager.run(`INSERT INTO users 
        (id, firstName, lastName, email, password, phone) 
        VALUES ($1, $2, $3, $4, $5, $6)`, 
        [userId, firstName, lastName, email, hashedPassword, phone || ''])

      // Generate JWT token
      const token = jwt.sign(
        { userId, email, firstName, lastName },
        JWT_SECRET,
        { expiresIn: '7d' }
      )

      res.status(201).json({
        message: 'User created successfully',
        token,
        user: { id: userId, firstName, lastName, email, phone: phone || '' }
      })
    } catch (dbError) {
      console.error('Database error:', dbError)
      res.status(500).json({ error: 'Database error' })
    }
  } catch (error) {
    console.error('Registration error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' })
    }

    const user = await dbManager.get('SELECT * FROM users WHERE email = $1', [email])

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' })
    }

    const isValidPassword = await bcrypt.compare(password, user.password)
    
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid email or password' })
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName },
      JWT_SECRET,
      { expiresIn: '7d' }
    )

    // Set CORS headers explicitly
    const origin = req.headers.origin;
    if (origin && origin.startsWith('chrome-extension://')) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
      res.setHeader('Access-Control-Allow-Origin', 'https://d1eqip28iq00w9.cloudfront.net');
    }
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    
    res.json({
      message: 'Login successful',
      token,
      user: { 
        id: user.id, 
        firstName: user.firstName, 
        lastName: user.lastName, 
        email: user.email,
        phone: user.phone || '',
        linkedin: user.linkedin || '',
        portfolio: user.portfolio || ''
      }
    })
  } catch (error) {
    console.error('Login error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Verify token
app.get('/api/auth/verify', authenticateToken, async (req, res) => {
  try {
    const user = await dbManager.get(
      'SELECT id, firstName, lastName, email, phone, linkedin, portfolio FROM users WHERE id = $1', 
      [req.user.userId]
    )

    if (!user) {
      return res.status(404).json({ error: 'User not found' })
    }

    res.json({
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone || '',
        linkedin: user.linkedin || '',
        portfolio: user.portfolio || ''
      }
    })
  } catch (error) {
    console.error('Database error:', error)
    res.status(500).json({ error: 'Database error' })
  }
})

// ==================== RESUME MANAGEMENT ROUTES ====================

// Parse resume file for auto-fill
app.post('/api/resumes/parse', authenticateToken, upload.single('resume'), async (req, res) => {
  try {
    console.log('=== RESUME PARSE REQUEST ===')
    console.log('User ID:', req.user.userId)
    console.log('File info:', req.file ? { 
      name: req.file.originalname, 
      size: req.file.size,
      path: req.file.path,
      mimetype: req.file.mimetype
    } : 'No file')
    
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' })
    }

    const filePath = req.file.path
    const fileName = req.file.originalname

    console.log('Starting resume parsing...')
    // Parse the resume file
    const parsedData = await parseResumeFile(filePath, fileName)
    console.log('Resume parsing completed successfully')

    // Clean up the temporary file
    try {
      fs.unlinkSync(filePath)
      console.log('Temporary file cleaned up')
    } catch (cleanupError) {
      console.error('Error cleaning up file:', cleanupError)
    }

    res.json({
      success: true,
      data: parsedData,
      message: 'Resume parsed successfully'
    })

  } catch (error) {
    console.error('=== RESUME PARSE ERROR ===')
    console.error('Error parsing resume:', error)
    console.error('Error stack:', error.stack)
    
    // Clean up file if it exists
    try {
      if (req.file && req.file.path) {
        fs.unlinkSync(req.file.path)
        console.log('Temporary file cleaned up after error')
      }
    } catch (cleanupError) {
      console.error('Error cleaning up file:', cleanupError)
    }

    res.status(500).json({ 
      error: 'Failed to parse resume',
      details: error.message,
      timestamp: new Date().toISOString()
    })
  }
})

// Get user's resumes
app.get('/api/resumes', authenticateToken, async (req, res) => {
  try {
    const resumes = await dbManager.all(
      'SELECT * FROM resumes WHERE userId = $1 ORDER BY isDefault DESC, createdAt DESC', 
      [req.user.userId]
    )

    const resumesWithParsedData = resumes.map(resume => {
      // Generate S3 URL for file access
      // Use stored fileUrl if available, otherwise generate from filePath
      let fileUrl = resume.fileurl || null
      if (!fileUrl && resume.filepath && resume.filepath.startsWith('resumes/')) {
        try {
          fileUrl = `https://${S3_BUCKET_NAME}.s3.${AWS_REGION}.amazonaws.com/${resume.filepath}`
        } catch (e) {
          console.error('Error generating S3 URL:', e)
          fileUrl = null
        }
      }

      // Parse work experiences and fix field mapping
      let workExperiences = []
      try {
        const rawWorkExp = resume.workexperiences || resume.workExperiences || '[]'
        const parsedWorkExp = typeof rawWorkExp === 'string' ? JSON.parse(rawWorkExp) : rawWorkExp
        workExperiences = parsedWorkExp.map(exp => ({
          ...exp,
          currentPosition: exp.current || exp.currentPosition || false // Fix field mapping
        }))
      } catch (e) {
        console.error('Error parsing work experiences:', e)
        workExperiences = []
      }

      // Parse educations
      let educations = []
      try {
        const rawEducations = resume.educations || '[]'
        educations = typeof rawEducations === 'string' ? JSON.parse(rawEducations) : rawEducations
      } catch (e) {
        console.error('Error parsing educations:', e)
        educations = []
      }

      // Parse skills
      let skills = []
      try {
        const rawSkills = resume.skills || '[]'
        skills = typeof rawSkills === 'string' ? JSON.parse(rawSkills) : rawSkills
      } catch (e) {
        console.error('Error parsing skills:', e)
        skills = []
      }

      return {
        // Fix all camelCase field mappings
        userId: resume.userid,
        fileName: resume.filename,
        filePath: resume.filepath,
        fileSize: resume.filesize,
        fileUrl, // Add S3 URL for file access
        firstName: resume.firstname,
        lastName: resume.lastname,
        residentStatus: resume.residentstatus,
        workedBefore: !!resume.workedbefore,
        disabilityStatus: resume.disabilitystatus,
        militaryStatus: resume.militarystatus,
        isDefault: resume.isdefault,
        createdAt: resume.createdat,
        updatedAt: resume.updatedat,
        // Parsed JSON fields
        skills,
        workExperiences,
        educations,
        // Add other fields from resume
        id: resume.id,
        title: resume.title,
        email: resume.email,
        phone: resume.phone,
        linkedin: resume.linkedin,
        address1: resume.address1,
        address2: resume.address2,
        city: resume.city,
        state: resume.state,
        postal: resume.postal,
        sponsorship: resume.sponsorship,
        gender: resume.gender,
        race: resume.race
      }
    })

    res.json(resumesWithParsedData)
  } catch (error) {
    console.error('Error fetching resumes:', error)
    res.status(500).json({ error: 'Failed to fetch resumes' })
  }
})

// Get individual resume by ID
app.get('/api/resumes/:resumeId', authenticateToken, async (req, res) => {
  try {
    const { resumeId } = req.params
    
    const resume = await dbManager.get(
      'SELECT * FROM resumes WHERE id = $1 AND userId = $2', 
      [resumeId, req.user.userId]
    )

    if (!resume) {
      return res.status(404).json({ error: 'Resume not found' })
    }

    // Parse JSON fields and fix field mapping
    let workExperiences = []
    try {
      const rawWorkExp = resume.workexperiences || resume.workExperiences || '[]'
      const parsedWorkExp = typeof rawWorkExp === 'string' ? JSON.parse(rawWorkExp) : rawWorkExp
      workExperiences = parsedWorkExp.map(exp => ({
        ...exp,
        currentPosition: exp.current || exp.currentPosition || false // Fix field mapping
      }))
    } catch (e) {
      console.error('Error parsing work experiences:', e)
      workExperiences = []
    }

    let educations = []
    try {
      const rawEducations = resume.educations || '[]'
      educations = typeof rawEducations === 'string' ? JSON.parse(rawEducations) : rawEducations
    } catch (e) {
      console.error('Error parsing educations:', e)
      educations = []
    }

    let skills = []
    try {
      const rawSkills = resume.skills || '[]'
      skills = typeof rawSkills === 'string' ? JSON.parse(rawSkills) : rawSkills
    } catch (e) {
      console.error('Error parsing skills:', e)
      skills = []
    }

    // Generate S3 URL for file access
    // Use stored fileUrl if available, otherwise generate from filepath
    let fileUrl = resume.fileurl || null
    if (!fileUrl && resume.filepath && resume.filepath.startsWith('resumes/')) {
      try {
        fileUrl = `https://${S3_BUCKET_NAME}.s3.${AWS_REGION}.amazonaws.com/${resume.filepath}`
      } catch (e) {
        console.error('Error generating S3 URL:', e)
        fileUrl = null
      }
    }

    const resumeWithParsedData = {
      // Fix all camelCase field mappings
      userId: resume.userid,
      fileName: resume.filename,
      filePath: resume.filepath,
      fileSize: resume.filesize,
      fileUrl, // Add S3 URL for file access
      firstName: resume.firstname,
      lastName: resume.lastname,
      residentStatus: resume.residentstatus,
      workedBefore: !!resume.workedbefore,
      disabilityStatus: resume.disabilitystatus,
      militaryStatus: resume.militarystatus,
      isDefault: resume.isdefault,
      createdAt: resume.createdat,
      updatedAt: resume.updatedat,
      // Parsed JSON fields
      skills,
      workExperiences,
      educations,
      // Add other fields from resume
      id: resume.id,
      title: resume.title,
      email: resume.email,
      phone: resume.phone,
      linkedin: resume.linkedin,
      address1: resume.address1,
      address2: resume.address2,
      city: resume.city,
      state: resume.state,
      postal: resume.postal,
      sponsorship: resume.sponsorship,
      gender: resume.gender,
      race: resume.race
    }

    res.json(resumeWithParsedData)
  } catch (error) {
    console.error('Error fetching resume:', error)
    res.status(500).json({ error: 'Failed to fetch resume' })
  }
})

// Upload new resume
app.post('/api/resumes', authenticateToken, upload.single('resume'), async (req, res) => {
  try {
    console.log('=== RESUME UPLOAD REQUEST ===')
    console.log('User ID:', req.user.userId)
    console.log('File info:', req.file ? { name: req.file.originalname, size: req.file.size } : 'No file')
    console.log('Body keys:', Object.keys(req.body))
    console.log('===============================')

    const { 
      title, 
      firstName, lastName, email, phone, linkedin,
      address1, address2, city, state, postal,
      sponsorship, residentStatus, workedBefore,
      disabilityStatus, gender, race, militaryStatus,
      skills, workExperiences, educations, isDefault 
    } = req.body

    // Body diagnostics
    try {
      console.log('Upload body snapshot:', {
        title,
        firstName,
        lastName,
        email,
        phone,
        linkedin,
        address1,
        city,
        state,
        postal,
        sponsorship,
        residentStatus,
        workedBefore,
        isDefault,
        skillsType: typeof skills,
        skillsLen: (skills || '').length,
        workExperiencesType: typeof workExperiences,
        workExperiencesLen: (workExperiences || '').length,
        educationsType: typeof educations,
        educationsLen: (educations || '').length
      })
    } catch (diagErr) {
      console.log('Body diagnostics logging error:', diagErr && diagErr.message)
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Resume file is required' })
    }

    if (!title) {
      return res.status(400).json({ error: 'Resume title is required' })
    }

    const resumeId = Date.now().toString() + '-' + Math.random().toString(36).substr(2, 9)
    console.log('Generated resumeId:', resumeId)

    // If this is set as default, unset all other defaults for this user
    if (isDefault === 'true') {
      await dbManager.run('UPDATE resumes SET isDefault = false WHERE userId = $1', [req.user.userId])
    }

    // Upload to S3
    const s3UploadResult = await uploadToS3(req.file, req.user.userId)
    console.log('S3 upload result (from route):', {
      key: s3UploadResult && s3UploadResult.key,
      url: s3UploadResult && s3UploadResult.url
    })

    // Clean up temporary local file after S3 upload
    try {
      fs.unlinkSync(req.file.path)
      console.log('Temporary file cleaned up after S3 upload')
    } catch (cleanupError) {
      console.error('Error cleaning up temporary file:', cleanupError)
    }

          await dbManager.run(`INSERT INTO resumes 
      (id, userId, title, fileName, filePath, fileurl, fileSize, 
       firstName, lastName, email, phone, linkedin,
       address1, address2, city, state, postal,
       sponsorship, residentStatus, workedBefore,
       disabilityStatus, gender, race, militaryStatus,
       skills, workExperiences, educations, isDefault)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28)`, [
      resumeId,
      req.user.userId,
      title,
      req.file.originalname, // Store original filename
      s3UploadResult.key, // Store S3 key
      s3UploadResult.url, // Store S3 URL
      req.file.size,
      firstName || '',
      lastName || '',
      email || '',
      phone || '',
      linkedin || '',
      address1 || '',
      address2 || '',
      city || '',
      state || '',
      postal || '',
      sponsorship || 'No',
      residentStatus || '',
      workedBefore === 'true',
      disabilityStatus || '',
      gender || '',
      race || '',
      militaryStatus || '',
      skills || '[]',
      workExperiences || '[]',
      educations || '[]',
      isDefault === 'true'
    ])

    console.log('DB insert success for resume:', {
      resumeId,
      filePath: s3UploadResult.key,
      fileUrl: s3UploadResult.url,
      size: req.file.size
    })

    res.status(201).json({
      message: 'Resume uploaded successfully',
      resume: {
        id: resumeId,
        title,
        fileName: req.file.originalname,
        filePath: s3UploadResult.key, // Return S3 key
        fileUrl: s3UploadResult.url, // Return S3 URL
        fileSize: req.file.size
      }
    })
  } catch (error) {
    console.error('Resume upload error:', error)
    console.error('Error stack:', error.stack)
    
    // Ensure we haven't already sent a response
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error', details: error.message })
    }
  }
})

// Update resume
app.put('/api/resumes/:resumeId', authenticateToken, upload.single('resume'), async (req, res) => {
  try {
    const { resumeId } = req.params
    
    console.log('=== RESUME UPDATE REQUEST ===')
    console.log('Resume ID:', resumeId)
    console.log('User ID:', req.user.userId)
    console.log('File info:', req.file ? { name: req.file.originalname, size: req.file.size } : 'No new file')
    console.log('Body keys:', Object.keys(req.body))
    console.log('===============================')

    const { 
      title, 
      firstName, lastName, email, phone, linkedin,
      address1, address2, city, state, postal,
      sponsorship, residentStatus, workedBefore,
      disabilityStatus, gender, race, militaryStatus,
      skills, workExperiences, educations, isDefault 
    } = req.body

    // Verify ownership
    const resume = await dbManager.get('SELECT userid FROM resumes WHERE id = $1', [resumeId])

    if (!resume || resume.userid !== req.user.userId) {
      return res.status(404).json({ error: 'Resume not found' })
    }

    // If setting as default, unset others
    if (isDefault === 'true') {
      await dbManager.run('UPDATE resumes SET isdefault = false WHERE userid = $1', [req.user.userId])
    }

    // Prepare update statement with enhanced schema (using correct database column names)
    let updateQuery = `UPDATE resumes SET 
      title = $1, 
      firstname = $2, lastname = $3, email = $4, phone = $5, linkedin = $6,
      address1 = $7, address2 = $8, city = $9, state = $10, postal = $11,
      sponsorship = $12, residentstatus = $13, workedbefore = $14,
      disabilitystatus = $15, gender = $16, race = $17, militarystatus = $18,
      skills = $19, workexperiences = $20, educations = $21, isdefault = $22, 
      updatedat = CURRENT_TIMESTAMP`

    let updateParams = [
      title,
      firstName || '',
      lastName || '',
      email || '',
      phone || '',
      linkedin || '',
      address1 || '',
      address2 || '',
      city || '',
      state || '',
      postal || '',
      sponsorship || 'No',
      residentStatus || '',
      workedBefore === 'true',
      disabilityStatus || '',
      gender || '',
      race || '',
      militaryStatus || '',
      skills || '[]',
      workExperiences || '[]',
      educations || '[]',
      isDefault === 'true'
    ]

    // If a new file is uploaded, update file info too
    if (req.file) {
      // Delete old file from S3 if it exists
      const existingResume = await dbManager.get('SELECT filePath FROM resumes WHERE id = $1', [resumeId])
      if (existingResume && existingResume.filePath) {
        try {
          await deleteFromS3(existingResume.filePath)
        } catch (deleteError) {
          console.error('Error deleting old file from S3:', deleteError)
        }
      }

      // Upload new file to S3
      const s3UploadResult = await uploadToS3(req.file, req.user.userId)
      
      updateQuery += `, fileName = $23, filePath = $24, fileUrl = $25, fileSize = $26`
      updateParams.push(req.file.originalname, s3UploadResult.key, s3UploadResult.url, req.file.size)
      updateQuery += ` WHERE id = $27 AND userId = $28`
      updateParams.push(resumeId, req.user.userId)
    } else {
      updateQuery += ` WHERE id = $23 AND userId = $24`
      updateParams.push(resumeId, req.user.userId)
    }

    await dbManager.run(updateQuery, updateParams)

    // Clean up temporary file if uploaded
    if (req.file) {
      try {
        fs.unlinkSync(req.file.path)
        console.log('Temporary file cleaned up after update')
      } catch (cleanupError) {
        console.error('Error cleaning up temporary file:', cleanupError)
      }
    }

    res.json({ 
      message: 'Resume updated successfully',
      resume: {
        id: resumeId,
        title,
        fileName: req.file ? req.file.originalname : 'No file update'
      }
    })
  } catch (error) {
    console.error('Resume update error:', error)
    console.error('Error stack:', error.stack)
    
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error', details: error.message })
    }
  }
})

// Delete resume
app.delete('/api/resumes/:resumeId', authenticateToken, async (req, res) => {
  try {
    const { resumeId } = req.params

    // Get resume details for file cleanup
    const resume = await dbManager.get('SELECT userId, filePath FROM resumes WHERE id = $1', [resumeId])

    if (!resume || resume.userId !== req.user.userId) {
      return res.status(404).json({ error: 'Resume not found' })
    }

    // Delete from database
    await dbManager.run('DELETE FROM resumes WHERE id = $1 AND userId = $2', [resumeId, req.user.userId])

    // Clean up file from S3
    try {
      const filePath = resume.filePath // This is the S3 key
      if (filePath) {
        await deleteFromS3(filePath)
      }
    } catch (fileError) {
      console.error('Error deleting file from S3:', fileError)
      // Continue anyway - database record is deleted
    }

    res.json({ message: 'Resume deleted successfully' })
  } catch (error) {
    console.error('Database error:', error)
    res.status(500).json({ error: 'Database error' })
  }
})

// Get resumes for a specific user (admin functionality)
app.get('/api/users/:userId/resumes', authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params
    
    // Check if current user is admin or the same user
    if (req.user.userId !== userId) {
      // For now, only allow users to access their own resumes
      // You can add admin role checking here later
      res.status(403).json({ error: 'Access denied' })
      return
    }
    
    const query = `
      SELECT * FROM resumes 
      WHERE userid = $1 
      ORDER BY isdefault DESC, createdat DESC
    `

    const resumes = await dbManager.all(query, [userId])
    
    // Map database lowercase field names to frontend camelCase
    const resumesWithParsedData = resumes.map(resume => {
      // Parse work experiences and fix field mapping
      let workExperiences = []
      try {
        const rawWorkExp = resume.workexperiences || resume.workExperiences || '[]'
        const parsedWorkExp = typeof rawWorkExp === 'string' ? JSON.parse(rawWorkExp) : rawWorkExp
        workExperiences = parsedWorkExp.map(exp => ({
          ...exp,
          currentPosition: exp.current || exp.currentPosition || false
        }))
      } catch (e) {
        console.error('Error parsing work experiences:', e)
        workExperiences = []
      }

      // Parse educations
      let educations = []
      try {
        const rawEducations = resume.educations || '[]'
        educations = typeof rawEducations === 'string' ? JSON.parse(rawEducations) : rawEducations
      } catch (e) {
        console.error('Error parsing educations:', e)
        educations = []
      }

      // Parse skills
      let skills = []
      try {
        const rawSkills = resume.skills || '[]'
        skills = typeof rawSkills === 'string' ? JSON.parse(rawSkills) : rawSkills
      } catch (e) {
        console.error('Error parsing skills:', e)
        skills = []
      }

      return {
        ...resume,
        // Fix all camelCase field mappings
        userId: resume.userid,
        fileName: resume.filename,
        filePath: resume.filepath,
        fileSize: resume.filesize,
        firstName: resume.firstname,
        lastName: resume.lastname,
        residentStatus: resume.residentstatus,
        workedBefore: !!resume.workedbefore,
        disabilityStatus: resume.disabilitystatus,
        militaryStatus: resume.militarystatus,
        isDefault: resume.isdefault,
        createdAt: resume.createdat,
        updatedAt: resume.updatedat,
        // Parsed JSON fields
        skills,
        workExperiences,
        educations
      }
    })

    res.json(resumesWithParsedData)
  } catch (error) {
    console.error('Error fetching user resumes:', error)
    res.status(500).json({ error: 'Failed to fetch user resumes' })
  }
})

// ==================== JOB APPLICATION ROUTES ====================

// Get user's job applications
app.get('/api/applications', authenticateToken, async (req, res) => {
  try {
    const query = `
      SELECT ja.*, r.title as resumeTitle, r.filename as resumeFileName
      FROM job_applications ja
      LEFT JOIN resumes r ON ja.resumeid = r.id
      WHERE ja.userid = $1
      ORDER BY ja.applicationdate DESC
    `

    const applications = await dbManager.all(query, [req.user.userId])
    
    // Map database lowercase field names to frontend camelCase
    const applicationsWithMappedFields = applications.map(app => ({
      ...app,
      // Map database fields to frontend expected fields
      userId: app.userid,
      resumeId: app.resumeid,
      jobUrl: app.joburl,
      companyName: app.companyname,
      jobTitle: app.jobtitle,
      applicationDate: app.applicationdate
    }))
    
    res.json(applicationsWithMappedFields)
  } catch (error) {
    console.error('Error fetching applications:', error)
    res.status(500).json({ error: 'Failed to fetch applications' })
  }
})

// Create job application
app.post('/api/applications', authenticateToken, async (req, res) => {
  try {
    const { resumeId, url, company, position, description, notes } = req.body

    if (!resumeId || !url || !company || !position) {
      return res.status(400).json({ error: 'Resume, URL, company, and position are required' })
    }

    // Verify resume belongs to user
    const resume = await dbManager.get('SELECT id FROM resumes WHERE id = $1 AND userid = $2', [resumeId, req.user.userId])

    if (!resume) {
      return res.status(400).json({ error: 'Invalid resume selected' })
    }

    const applicationId = Date.now().toString() + '-' + Math.random().toString(36).substr(2, 9)

    await dbManager.run(`INSERT INTO job_applications 
      (id, userid, resumeid, joburl, companyname, jobtitle, notes, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`, [
      applicationId,
      req.user.userId,
      resumeId,
      url,
      company,
      position,
      notes || ''
    ])

    res.status(201).json({
      message: 'Job application created successfully',
      application: {
        id: applicationId,
        resumeId,
        url,
        company,
        position,
        description: description || '',
        notes: notes || '',
        status: 'pending'
      }
    })
  } catch (error) {
    console.error('Application creation error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Update application status
app.patch('/api/applications/:applicationId', authenticateToken, async (req, res) => {
  try {
    const { applicationId } = req.params
    const { status, notes } = req.body

    const validStatuses = ['pending', 'applied', 'rejected', 'interview', 'offer', 'hired']
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' })
    }

    // Verify ownership
    const application = await dbManager.get('SELECT userid FROM job_applications WHERE id = $1', [applicationId])

    if (!application || application.userid !== req.user.userId) {
      return res.status(404).json({ error: 'Application not found' })
    }

    const updates = []
    const values = []
    let paramIndex = 1

    if (status) {
      updates.push(`status = $${paramIndex++}`)
      values.push(status)
      
      if (status === 'applied') {
        updates.push('appliedDate = CURRENT_TIMESTAMP')
      }
    }

    if (notes !== undefined) {
      updates.push(`notes = $${paramIndex++}`)
      values.push(notes)
    }

    if (updates.length === 0) {
      return res.json({ message: 'No changes to update' })
    }

    values.push(applicationId, req.user.userId)

    await dbManager.run(`UPDATE job_applications SET ${updates.join(', ')} WHERE id = $${paramIndex++} AND userid = $${paramIndex}`, values)

    res.json({ message: 'Application updated successfully' })
  } catch (error) {
    console.error('Error updating application:', error)
    res.status(500).json({ error: 'Failed to update application' })
  }
})

// ==================== OPENAI ROUTES ====================

// General OpenAI API call endpoint
app.post('/api/openai/chat', authenticateToken, async (req, res) => {
  try {
    const { question, model = 'gpt-4', temperature = 0.7, maxTokens = 5000 } = req.body

    if (!question) {
      return res.status(400).json({ error: 'Question is required' })
    }

    // Validate model
    const validModels = ['gpt-4', 'gpt-4-turbo', 'gpt-3.5-turbo']
    if (!validModels.includes(model)) {
      return res.status(400).json({ error: 'Invalid model. Supported models: gpt-4, gpt-4-turbo, gpt-3.5-turbo' })
    }

    console.log('=== OPENAI CHAT REQUEST ===')
    console.log('User ID:', req.user.userId)
    console.log('Question:', question.substring(0, 100) + '...')
    console.log('Model:', model)
    console.log('Temperature:', temperature)
    console.log('Max Tokens:', maxTokens)
    console.log('============================')

    const response = await openai.chat.completions.create({
      model: model,
      messages: [
        { role: "user", content: question }
      ],
      temperature: temperature,
      max_tokens: maxTokens
    })

    const answer = response.choices[0].message.content

    console.log('=== OPENAI CHAT RESPONSE ===')
    console.log('Response length:', answer.length)
    console.log('Usage:', response.usage)
    console.log('=============================')

    res.json({
      success: true,
      question: question,
      answer: answer,
      model: model,
      usage: response.usage,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('=== OPENAI CHAT ERROR ===')
    console.error('Error:', error.message)
    console.error('Error code:', error.code)
    console.error('==========================')
    
    res.status(500).json({ 
      error: 'Failed to get OpenAI response',
      details: error.message,
      timestamp: new Date().toISOString()
    })
  }
})

// OpenAI API call with custom API key (for testing or admin use)
app.post('/api/openai/chat-custom', async (req, res) => {
  try {
    const { question, apiKey, model = 'gpt-4', temperature = 0.7, maxTokens = 5000 } = req.body

    if (!question) {
      return res.status(400).json({ error: 'Question is required' })
    }

    if (!apiKey) {
      return res.status(400).json({ error: 'API key is required' })
    }

    // Validate model
    const validModels = ['gpt-4', 'gpt-4-turbo', 'gpt-3.5-turbo']
    if (!validModels.includes(model)) {
      return res.status(400).json({ error: 'Invalid model. Supported models: gpt-4, gpt-4-turbo, gpt-3.5-turbo' })
    }

    console.log('=== OPENAI CUSTOM CHAT REQUEST ===')
    console.log('Question:', question.substring(0, 100) + '...')
    console.log('Model:', model)
    console.log('API Key provided:', !!apiKey)
    console.log('===================================')

    // Create OpenAI instance with custom API key
    const customOpenai = new OpenAI({
      apiKey: apiKey
    })

    const response = await customOpenai.chat.completions.create({
      model: model,
      messages: [
        { role: "user", content: question }
      ],
      temperature: temperature,
      max_tokens: maxTokens
    })

    const answer = response.choices[0].message.content

    console.log('=== OPENAI CUSTOM CHAT RESPONSE ===')
    console.log('Response length:', answer.length)
    console.log('Usage:', response.usage)
    console.log('====================================')

    res.json({
      success: true,
      question: question,
      answer: answer,
      model: model,
      usage: response.usage,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('=== OPENAI CUSTOM CHAT ERROR ===')
    console.error('Error:', error.message)
    console.error('Error code:', error.code)
    console.error('=================================')
    
    res.status(500).json({ 
      error: 'Failed to get OpenAI response',
      details: error.message,
      timestamp: new Date().toISOString()
    })
  }
})

// ==================== ADMIN ROUTES ====================

// Get all users (admin)
app.get('/api/admin/users', async (req, res) => {
  try {
    const users = await dbManager.all('SELECT id, firstName, lastName, email, createdAt FROM users ORDER BY createdAt DESC')
    res.json(users)
  } catch (error) {
    console.error('Error fetching users:', error)
    res.status(500).json({ error: 'Failed to fetch users' })
  }
})

// Get all applications (admin)
app.get('/api/admin/applications', async (req, res) => {
  try {
    const query = `
      SELECT ja.*, u.firstName, u.lastName, u.email, r.title as resumeTitle
      FROM job_applications ja
      JOIN users u ON ja.userId = u.id
      LEFT JOIN resumes r ON ja.resumeId = r.id
      ORDER BY ja.createdAt DESC
    `

    const applications = await dbManager.all(query)
    res.json(applications)
  } catch (error) {
    console.error('Error fetching applications:', error)
    res.status(500).json({ error: 'Failed to fetch applications' })
  }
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
process.on('SIGINT', async () => {
  console.log('Shutting down gracefully...')
  try {
    await dbManager.close()
    console.log('Database connection closed.')
  } catch (error) {
    console.error('Error closing database:', error.message)
  }
  process.exit(0)
});

// Initialize database connection and start server
(async () => {
  try {
    await dbManager.connect()
    
    // IP update functionality removed - handled manually

    app.listen(PORT, '0.0.0.0', () => {
      const databaseType = process.env.USE_POSTGRES === 'true' ? 'RDS PostgreSQL' : 'SQLite'
      console.log(`Enhanced server running on port ${PORT}`)
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`)
      console.log(`Database: ${databaseType}`)
      console.log(`Uploads directory: ${uploadsDir}`)
      console.log(`JWT Secret configured: ${!!JWT_SECRET}`)
      console.log(`OpenAI API configured: ${!!OPENAI_API_KEY && OPENAI_API_KEY !== 'your-openai-api-key-here'}`)
      console.log('🎯 Backend IP available at: /api/config/backend-ip')
    })
  } catch (error) {
    console.error('Failed to connect to database:', error)
    process.exit(1)
  }
})()
