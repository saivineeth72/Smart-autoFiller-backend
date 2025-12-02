const sqlite3 = require('sqlite3').verbose()
const { Pool } = require('pg')
const path = require('path')

// Database configuration based on environment
const isDevelopment = process.env.NODE_ENV !== 'production'

// SQLite configuration (development)
const sqliteConfig = {
  database: path.join(__dirname, '..', 'enhanced-database.sqlite')
}

// PostgreSQL configuration (production/AWS)
const postgresConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'job_application_builder',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
  ssl: process.env.USE_POSTGRES === 'true' ? { rejectUnauthorized: false } : false,
  max: 10, // Standard pool size for RDS
  min: 2, // Keep connections alive
  idleTimeoutMillis: 30000, // Standard idle timeout
  connectionTimeoutMillis: 10000, // Standard connection timeout
  acquireTimeoutMillis: 30000, // Standard acquire timeout
}

class DatabaseManager {
  constructor() {
    this.db = null
    this.isPostgres = process.env.USE_POSTGRES === 'true' || process.env.NODE_ENV === 'production'
  }

  async connect() {
    if (this.isPostgres) {
      console.log('🐘 Connecting to PostgreSQL...')
      this.db = new Pool(postgresConfig)
      
      try {
        const client = await this.db.connect()
        console.log('✅ Connected to PostgreSQL database')
        client.release()
        return this.db
      } catch (error) {
        console.error('❌ PostgreSQL connection failed:', error)
        throw error
      }
    } else {
      console.log('📁 Connecting to SQLite...')
      return new Promise((resolve, reject) => {
        this.db = new sqlite3.Database(sqliteConfig.database, (err) => {
          if (err) {
            console.error('❌ SQLite connection failed:', err)
            reject(err)
          } else {
            console.log('✅ Connected to SQLite database')
            resolve(this.db)
          }
        })
      })
    }
  }

  // Unified query method that works with both SQLite and PostgreSQL
  async query(sql, params = []) {
    if (this.isPostgres) {
      // PostgreSQL uses $1, $2, etc. for parameters
      const pgSql = this.convertSqliteToPostgres(sql)
      try {
        const result = await this.db.query(pgSql, params)
        return result.rows
      } catch (error) {
        console.error('PostgreSQL query error:', error)
        throw error
      }
    } else {
      // SQLite uses ? for parameters
      return new Promise((resolve, reject) => {
        if (sql.toUpperCase().startsWith('SELECT')) {
          this.db.all(sql, params, (err, rows) => {
            if (err) reject(err)
            else resolve(rows)
          })
        } else {
          this.db.run(sql, params, function(err) {
            if (err) reject(err)
            else resolve({ changes: this.changes, lastID: this.lastID })
          })
        }
      })
    }
  }

  // Convenience: return first row or null
  async get(sql, params = []) {
    const rows = await this.query(sql, params)
    return rows && rows.length > 0 ? rows[0] : null
  }

  // Convenience: alias for query returning all rows
  async all(sql, params = []) {
    return this.query(sql, params)
  }

  // Convenience: execute non-SELECT statements
  async run(sql, params = []) {
    if (this.isPostgres) {
      const pgSql = this.convertSqliteToPostgres(sql)
      await this.db.query(pgSql, params)
      return { changes: 1, lastID: null } // PostgreSQL doesn't return lastID/changes directly for all ops
    } else {
      return new Promise((resolve, reject) => {
        this.db.run(sql, params, function(err) {
          if (err) reject(err)
          else resolve({ changes: this.changes, lastID: this.lastID })
        })
      })
    }
  }

  // Convert SQLite-style SQL to PostgreSQL-style
  convertSqliteToPostgres(sql) {
    let pgSql = sql
    
    // Convert ? placeholders to $1, $2, etc.
    let paramCount = 1
    pgSql = pgSql.replace(/\?/g, () => `$${paramCount++}`)
    
    // Convert SQLite-specific syntax to PostgreSQL
    pgSql = pgSql.replace(/AUTOINCREMENT/gi, 'SERIAL')
    pgSql = pgSql.replace(/DATETIME DEFAULT CURRENT_TIMESTAMP/gi, 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP')
    pgSql = pgSql.replace(/TEXT/gi, 'VARCHAR')
    
    return pgSql
  }

  async close() {
    if (this.isPostgres && this.db) {
      await this.db.end()
      console.log('🐘 PostgreSQL connection closed')
    } else if (this.db) {
      this.db.close((err) => {
        if (err) console.error('SQLite close error:', err)
        else console.log('📁 SQLite connection closed')
      })
    }
  }

  // Get the underlying database connection
  getConnection() {
    return this.db
  }

  // Check if using PostgreSQL
  isUsingPostgres() {
    return this.isPostgres
  }
}

module.exports = new DatabaseManager()
