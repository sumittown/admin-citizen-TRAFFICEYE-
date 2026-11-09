const fs = require('fs');
const path = require('path');

// Load environment variables from .env file
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Connection configuration using environment variables or default values
const config = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'trafficeye'
};


async function verifyDatabase() {
  console.log('==================================================');
  console.log('   TrafficEye Database Verification System   ');
  console.log('==================================================\n');

  let Client;
  try {
    Client = require('pg').Client;
  } catch (err) {
    console.error('❌ Error: The "pg" package is not installed.');
    console.log('To run this verification script, please execute:');
    console.log('  npm install pg\n');
    console.log('Remaining setup requirements:');
    console.log('1. Install Node dependencies (pg).');
    console.log('2. Ensure PostgreSQL is installed locally and running.');
    console.log('3. Ensure the PostGIS extension is installed on PostgreSQL.');
    process.exit(1);
  }

  const client = new Client(config);

  try {
    console.log(`Attempting to connect to PostgreSQL database:`);
    console.log(`  Host:     ${config.host}`);
    console.log(`  Port:     ${config.port}`);
    console.log(`  User:     ${config.user}`);
    console.log(`  Database: ${config.database}\n`);

    await client.connect();
    console.log('✅ Connection to PostgreSQL established successfully.\n');

    // 1. Check PostGIS Extension
    console.log('Checking PostGIS spatial extension...');
    const postgisRes = await client.query(`
      SELECT extname, extversion FROM pg_extension WHERE extname = 'postgis';
    `);
    if (postgisRes.rows.length === 0) {
      throw new Error('PostGIS extension is not installed or enabled in this database. Run: CREATE EXTENSION postgis;');
    }
    console.log(`✅ PostGIS is enabled (Version: ${postgisRes.rows[0].extversion}).\n`);

    // 2. Check Tables Presence
    console.log('Checking schema tables...');
    const tablesToCheck = ['users', 'categories', 'reports', 'report_status_history'];
    for (const tableName of tablesToCheck) {
      const tableRes = await client.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_schema = 'public' AND table_name = $1
        );
      `, [tableName]);
      
      if (!tableRes.rows[0].exists) {
        throw new Error(`Table "${tableName}" does not exist. Please run migration: 001_initial_schema.sql`);
      }
      console.log(`✅ Table "${tableName}" is present.`);
    }
    console.log('');

    // 3. Check Seed Categories
    console.log('Checking category list...');
    const categoryRes = await client.query('SELECT name FROM categories ORDER BY name;');
    const categoriesFound = categoryRes.rows.map(r => r.name);
    const expectedCategories = [
      'Accident', 'Broken Traffic Signal', 'Illegal Parking', 
      'Other', 'Pothole', 'Road Blockage', 'Traffic Jam'
    ];

    const missingCategories = expectedCategories.filter(cat => !categoriesFound.includes(cat));
    if (missingCategories.length > 0) {
      throw new Error(`Missing expected categories: ${missingCategories.join(', ')}. Please run migration: 002_seed_categories.sql`);
    }
    console.log(`✅ Seed categories verified (${categoriesFound.length} items found).\n`);

    // 4. Test Spatial Queries and Constraints in a transaction
    console.log('Testing write operations and geographic calculations...');
    
    // Start a transaction so we don't pollute the database with mock records
    await client.query('BEGIN;');

    // Insert dummy user
    const userInsertRes = await client.query(`
      INSERT INTO users (name, email, password_hash, role)
      VALUES ('Test Citizen', 'test_citizen@trafficeye.local', 'mock_hash_value', 'citizen')
      RETURNING id;
    `);
    const dummyUserId = userInsertRes.rows[0].id;
    console.log(`  - Mock user created (ID: ${dummyUserId})`);

    // Get category id for Pothole
    const catRes = await client.query("SELECT id FROM categories WHERE name = 'Pothole';");
    const potholeCategoryId = catRes.rows[0].id;

    // Insert mock report with coordinates in SRID 4326 (e.g. latitude 12.9716, longitude 77.5946 - Bengaluru)
    const reportInsertRes = await client.query(`
      INSERT INTO reports (user_id, category_id, description, location, status)
      VALUES ($1, $2, 'Test pothole description near Central Park', ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326), 'pending')
      RETURNING id, ST_AsText(location) as location_text;
    `, [dummyUserId, potholeCategoryId]);
    const dummyReportId = reportInsertRes.rows[0].id;
    console.log(`  - Mock report created (ID: ${dummyReportId}, Geolocation: ${reportInsertRes.rows[0].location_text})`);

    // Create history logs
    const historyInsertRes = await client.query(`
      INSERT INTO report_status_history (report_id, status, changed_by)
      VALUES ($1, 'under_review', $2)
      RETURNING id;
    `, [dummyReportId, dummyUserId]);
    console.log(`  - Mock status history logged (ID: ${historyInsertRes.rows[0].id})`);

    // Basic geographic nearby distance query (Searching within 10km of coordinates 77.5900, 12.9700)
    console.log('  - Testing nearby geographic search (ST_DWithin & ST_Distance)...');
    const nearbyRes = await client.query(`
      SELECT id, description, ST_AsText(location) as coordinates,
             ST_Distance(location::geography, ST_MakePoint(77.5900, 12.9700)::geography) as distance_meters
      FROM reports
      WHERE ST_DWithin(location::geography, ST_MakePoint(77.5900, 12.9700)::geography, 10000);
    `);
    
    if (nearbyRes.rows.length === 0) {
      throw new Error('Nearby query test failed: The inserted point was not found in the search radius.');
    }
    
    const distance = Math.round(nearbyRes.rows[0].distance_meters);
    console.log(`    ✅ Success: Found report ${nearbyRes.rows[0].id} located ${distance} meters away.`);

    // Rollback the transaction to keep database clean
    await client.query('ROLLBACK;');
    console.log('  - Rollback transaction complete (Database left clean).\n');

    console.log('🎉 ALL DATABASE VERIFICATION TESTS PASSED SUCCESSFULLY! 🎉');

  } catch (error) {
    console.error('\n❌ Database Verification Failed!');
    console.error(`Error details: ${error.message}\n`);
    console.log('Remaining setup requirements:');
    console.log('1. Check connection credentials.');
    console.log('2. Ensure PostgreSQL and PostGIS are running.');
    console.log('3. Run migration files located in "db/migrations/" in sequential order.');
    process.exitCode = 1;

    // Attempt rollback if error occurred inside transaction
    try {
      await client.query('ROLLBACK;');
    } catch (_) {}

  } finally {
    await client.end();
  }
}

verifyDatabase();
