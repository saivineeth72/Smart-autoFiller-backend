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

async function viewProductionSummary() {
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
    
    // Show table summary
    console.log('\n📊 Table Summary:')
    let totalRows = 0
    
    for (let i = 0; i < tables.length; i++) {
      const tableName = tables[i]
      
      // Get row count
      const countResult = await client.query(`SELECT COUNT(*) as count FROM "${tableName}"`)
      const rowCount = parseInt(countResult.rows[0].count)
      totalRows += rowCount
      
      console.log(`  ${i + 1}. ${tableName}: ${rowCount} rows`)
    }
    
    // Show database summary
    console.log('\n📈 Database Summary:')
    console.log(`  Total Tables: ${tables.length}`)
    console.log(`  Total Rows: ${totalRows}`)
    
    console.log('\n✅ Production database summary completed successfully!')
    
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
  
  viewProductionSummary()
    .then(() => {
      console.log('\n🚀 Script completed successfully')
      process.exit(0)
    })
    .catch((error) => {
      console.error('\n💥 Script failed:', error)
      process.exit(1)
    })
}

module.exports = { viewProductionSummary }












