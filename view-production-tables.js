require('dotenv').config()
const { Client } = require('pg')

// Production database configuration
const productionConfig = {
  host: 'job-app-builder-rds.c7mg6m8oc1ya.us-west-1.rds.amazonaws.com',
  port: 5432,
  database: 'job_application_builder',
  user: 'postgres',
  password: process.env.DB_PASSWORD,
  ssl: {
    rejectUnauthorized: false
  }
}

async function viewProductionTables() {
  const client = new Client(productionConfig)
  
  try {
    console.log('🔍 Connecting to AWS PostgreSQL database...')
    console.log('📊 Database:', productionConfig.database)
    console.log('🌐 Host:', productionConfig.host)
    
    // Connect to production database
    await client.connect()
    console.log('✅ Connected to production database')
    
    // Get all tables
    console.log('\n📋 Getting all tables...')
    const tablesResult = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name
    `)
    
    const tables = tablesResult.rows.map(row => row.table_name)
    console.log(`Found ${tables.length} table(s) in production database:`)
    
    // Show each table with its structure and row count
    for (let i = 0; i < tables.length; i++) {
      const tableName = tables[i]
      console.log(`\n${i + 1}. 📊 Table: ${tableName}`)
      
      // Get table structure
      const columnsResult = await client.query(`
        SELECT 
          c.column_name,
          c.data_type,
          c.is_nullable,
          c.column_default,
          CASE WHEN pk.column_name IS NOT NULL THEN 'PRIMARY KEY' ELSE '' END as key_constraint
        FROM information_schema.columns c
        LEFT JOIN (
          SELECT kcu.column_name
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
          WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_name = $1
        ) pk ON c.column_name = pk.column_name
        WHERE c.table_name = $1
        ORDER BY c.ordinal_position
      `, [tableName])
      
      console.log('  Structure:')
      columnsResult.rows.forEach(col => {
        const nullable = col.is_nullable === 'YES' ? '' : 'NOT NULL'
        const primaryKey = col.key_constraint || ''
        console.log(`    - ${col.column_name} (${col.data_type}) ${nullable} ${primaryKey}`)
      })
      
      // Get row count
      const countResult = await client.query(`SELECT COUNT(*) as count FROM "${tableName}"`)
      const rowCount = parseInt(countResult.rows[0].count)
      console.log(`  Rows: ${rowCount}`)
      
      // Show sample data for tables with data
      if (rowCount > 0) {
        const sampleSize = Math.min(3, rowCount)
        console.log(`  Sample data: (showing first ${sampleSize} rows of ${rowCount} total)`)
        
        const sampleResult = await client.query(`SELECT * FROM "${tableName}" LIMIT ${sampleSize}`)
        sampleResult.rows.forEach((row, rowIndex) => {
          console.log(`    Row ${rowIndex + 1}:`, JSON.stringify(row, null, 2))
        })
      } else {
        console.log('  Sample data: No data')
      }
    }
    
    // Show database summary
    console.log('\n📊 Database Summary:')
    const totalTables = tables.length
    let totalRows = 0
    
    for (const tableName of tables) {
      const countResult = await client.query(`SELECT COUNT(*) as count FROM "${tableName}"`)
      totalRows += parseInt(countResult.rows[0].count)
    }
    
    console.log(`  Total Tables: ${totalTables}`)
    console.log(`  Total Rows: ${totalRows}`)
    
    console.log('\n✅ Production database inspection completed successfully!')
    
  } catch (error) {
    console.error('❌ Error accessing production database:', error.message)
    console.error('Error details:', error)
    throw error
  } finally {
    await client.end()
  }
}

// Run the script
if (require.main === module) {
  if (!process.env.DB_PASSWORD) {
    console.error('❌ DB_PASSWORD environment variable is required for production database access')
    console.log('💡 Set it with: export DB_PASSWORD="your-production-db-password"')
    process.exit(1)
  }
  
  viewProductionTables()
    .then(() => {
      console.log('\n🚀 Script completed successfully')
      process.exit(0)
    })
    .catch((error) => {
      console.error('\n💥 Script failed:', error)
      process.exit(1)
    })
}

module.exports = { viewProductionTables }
