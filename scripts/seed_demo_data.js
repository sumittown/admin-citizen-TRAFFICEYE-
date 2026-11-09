/**
 * TrafficEye Demonstration Data Seeder (Phase 8.3)
 *
 * Safely seeds optional demonstration traffic reports for the Citizen App
 * and Admin Dashboard.
 *
 * Features & Guarantees:
 * - 100% Optional: Never executed automatically by start_demo.bat
 * - Fully Idempotent: Uses exact deterministic markers ([DEMO:POTHOLE_01], etc.)
 *   to detect existing records. Repeated executions skip without creating duplicates.
 * - Reuses existing verified citizen account (no fake accounts created)
 * - Uses valid category IDs queried dynamically by name from categories table
 * - Valid PostGIS geography points (SRID 4326) using correct (longitude, latitude) order
 * - Fully preserves required initial and transition report_status_history timeline entries
 * - Atomic: Wrapped in a database transaction with rollback on any failure
 * - Non-destructive: Never modifies or deletes existing users, reports, or uploads
 * - Safe: Never prints passwords, hashes, tokens, or database secrets
 */

const fs = require('fs');
const path = require('path');

// --- Load Environment Configuration ---
let dotenv;
try {
  dotenv = require('dotenv');
} catch {
  try {
    dotenv = require(path.resolve(__dirname, '../backend/node_modules/dotenv'));
  } catch (err) {
    console.error('❌ Error: "dotenv" package not found.');
    process.exit(1);
  }
}

const rootEnv = path.resolve(__dirname, '../.env');
const backendEnv = path.resolve(__dirname, '../backend/.env');

if (fs.existsSync(backendEnv)) {
  dotenv.config({ path: backendEnv });
}
if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
}

// --- Load PostgreSQL Driver ---
let Pool;
try {
  Pool = require('pg').Pool;
} catch {
  try {
    Pool = require(path.resolve(__dirname, '../backend/node_modules/pg')).Pool;
  } catch (err) {
    console.error('❌ Error: "pg" package not found.');
    process.exit(1);
  }
}

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'trafficeye',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

// --- Approved Demo Data Specification ---
const DEMO_SPECIFICATION = [
  {
    marker: '[DEMO:POTHOLE_01]',
    categoryName: 'Pothole',
    status: 'pending',
    latitude: 12.9738,
    longitude: 77.6119,
    description: '[DEMO:POTHOLE_01] Severe road surface pothole near pedestrian crossing on MG Road causing two-wheeler hazard.',
    imageUrl: null,
    history: [
      {
        status: 'pending',
        actor: 'citizen',
        remarks: '[DEMO] Initial report submitted',
      },
    ],
  },
  {
    marker: '[DEMO:SIGNAL_02]',
    categoryName: 'Broken Traffic Signal',
    status: 'under_review',
    latitude: 12.9702,
    longitude: 77.6074,
    description: '[DEMO:SIGNAL_02] Traffic light head malfunctioning and dark at Brigade Road junction causing intersection gridlock.',
    imageUrl: null,
    history: [
      {
        status: 'pending',
        actor: 'citizen',
        remarks: '[DEMO] Initial report submitted',
      },
      {
        status: 'under_review',
        actor: 'admin',
        remarks: '[DEMO] Assigned to traffic engineering team for inspection',
      },
    ],
  },
  {
    marker: '[DEMO:PARKING_03]',
    categoryName: 'Illegal Parking',
    status: 'in_progress',
    latitude: 12.9822,
    longitude: 77.6083,
    description: '[DEMO:PARKING_03] Commercial delivery trucks parked in designated bus bay on Commercial Street blocking pedestrian walkway.',
    imageUrl: null,
    history: [
      {
        status: 'pending',
        actor: 'citizen',
        remarks: '[DEMO] Initial report submitted',
      },
      {
        status: 'in_progress',
        actor: 'admin',
        remarks: '[DEMO] Towing and enforcement squad dispatched',
      },
    ],
  },
];

async function seedDemoData() {
  console.log('======================================================================');
  console.log('       TrafficEye Phase 8.3 — Optional Demo Data Seeder               ');
  console.log('======================================================================\n');

  const client = await pool.connect();
  let inTransaction = false;

  try {
    // ------------------------------------------------------------------------
    // Step 1: Verify & Select Existing Citizen Account
    // ------------------------------------------------------------------------
    console.log('[Stage 1/5] Verifying existing citizen account...');
    const candidateEmails = ['dashboard-citizen@example.com', 'citizentest@trafficeye.local'];
    const citizenRes = await client.query(
      `SELECT id, name, email, role
       FROM users
       WHERE email = ANY($1::text[]) AND role = 'citizen'
       ORDER BY id ASC;`,
      [candidateEmails]
    );

    if (citizenRes.rows.length === 0) {
      throw new Error(
        'No suitable existing citizen account found in the database. ' +
        'Expected either dashboard-citizen@example.com or citizentest@trafficeye.local with role="citizen".'
      );
    }

    const citizenUser = citizenRes.rows[0];
    console.log(`  ✅ Selected citizen reporter: "${citizenUser.name}" <${citizenUser.email}> (ID: ${citizenUser.id})\n`);

    // ------------------------------------------------------------------------
    // Step 2: Verify Existing Admin Account (for transition status logs)
    // ------------------------------------------------------------------------
    console.log('[Stage 2/5] Verifying admin account for status history transitions...');
    const adminRes = await client.query(
      `SELECT id, name, email, role
       FROM users
       WHERE role = 'admin'
       ORDER BY id ASC
       LIMIT 1;`
    );

    if (adminRes.rows.length === 0) {
      throw new Error('No administrator user found in the database for status history transitions.');
    }

    const adminUser = adminRes.rows[0];
    console.log(`  ✅ Selected admin reviewer: "${adminUser.name}" <${adminUser.email}> (ID: ${adminUser.id})\n`);

    // ------------------------------------------------------------------------
    // Step 3: Query & Map Category IDs Dynamically
    // ------------------------------------------------------------------------
    console.log('[Stage 3/5] Querying category catalog from database...');
    const requiredCategoryNames = [...new Set(DEMO_SPECIFICATION.map((s) => s.categoryName))];
    const categoryRes = await client.query(
      `SELECT id, name FROM categories WHERE name = ANY($1::text[]);`,
      [requiredCategoryNames]
    );

    const categoryMap = {};
    for (const row of categoryRes.rows) {
      categoryMap[row.name] = row.id;
    }

    for (const name of requiredCategoryNames) {
      if (!categoryMap[name]) {
        throw new Error(`Required category "${name}" was not found in the database.`);
      }
    }
    console.log(`  ✅ Categories resolved: ${JSON.stringify(categoryMap)}\n`);

    // ------------------------------------------------------------------------
    // Step 4: Begin Transaction and Process Each Demo Report
    // ------------------------------------------------------------------------
    console.log('[Stage 4/5] Processing demo records (Transaction started)...');
    await client.query('BEGIN');
    inTransaction = true;

    const summaryResults = [];
    let createdCount = 0;
    let skippedCount = 0;

    for (const spec of DEMO_SPECIFICATION) {
      // Reliable Idempotency Check: search for exact marker in description
      const existingRes = await client.query(
        `SELECT id, category_id, description, status,
                ST_X(location) AS longitude, ST_Y(location) AS latitude,
                created_at
         FROM reports
         WHERE description LIKE $1;`,
        [`${spec.marker}%`]
      );

      // Integrity check: fail immediately if duplicate markers exist
      if (existingRes.rows.length > 1) {
        throw new Error(
          `Data integrity violation: Multiple existing reports found with marker "${spec.marker}". ` +
          `Report IDs: ${existingRes.rows.map((r) => r.id).join(', ')}`
        );
      }

      if (existingRes.rows.length === 1) {
        // Record already exists — skip without modifying
        const existingReport = existingRes.rows[0];
        skippedCount++;
        summaryResults.push({
          marker: spec.marker,
          action: 'SKIPPED (EXISTS)',
          reportId: existingReport.id,
          category: spec.categoryName,
          status: existingReport.status,
          latitude: parseFloat(existingReport.latitude).toFixed(4),
          longitude: parseFloat(existingReport.longitude).toFixed(4),
        });
        console.log(`  * ${spec.marker} [SKIPPED] — Already exists as Report ID #${existingReport.id}`);
        continue;
      }

      // Record does not exist — insert new report
      const categoryId = categoryMap[spec.categoryName];
      const insertReportQuery = `
        INSERT INTO reports (user_id, category_id, description, image_url, location, status)
        VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326), $7)
        RETURNING id, user_id, category_id, description, status,
                  ST_X(location) AS longitude, ST_Y(location) AS latitude,
                  created_at, updated_at;
      `;

      // Note PostGIS coordinate order: $5 is longitude, $6 is latitude
      const reportValues = [
        citizenUser.id,
        categoryId,
        spec.description,
        spec.imageUrl,
        spec.longitude,
        spec.latitude,
        spec.status,
      ];

      const reportResult = await client.query(insertReportQuery, reportValues);
      const newReport = reportResult.rows[0];

      // Insert required status history timeline records
      for (const hist of spec.history) {
        const actorId = hist.actor === 'admin' ? adminUser.id : citizenUser.id;
        const insertHistoryQuery = `
          INSERT INTO report_status_history (report_id, status, changed_by, remarks)
          VALUES ($1, $2, $3, $4)
          RETURNING id, report_id, status, changed_by, remarks, changed_at;
        `;
        await client.query(insertHistoryQuery, [
          newReport.id,
          hist.status,
          actorId,
          hist.remarks,
        ]);
      }

      createdCount++;
      summaryResults.push({
        marker: spec.marker,
        action: 'CREATED',
        reportId: newReport.id,
        category: spec.categoryName,
        status: newReport.status,
        latitude: parseFloat(newReport.latitude).toFixed(4),
        longitude: parseFloat(newReport.longitude).toFixed(4),
      });
      console.log(`  * ${spec.marker} [CREATED] — New Report ID #${newReport.id} (status: ${newReport.status})`);
    }

    await client.query('COMMIT');
    inTransaction = false;
    console.log('\n[Stage 5/5] Transaction committed successfully.\n');

    // ------------------------------------------------------------------------
    // Summary Report
    // ------------------------------------------------------------------------
    console.log('======================================================================');
    console.log('                      DEMO SEED EXECUTION SUMMARY                     ');
    console.log('======================================================================');
    console.table(summaryResults);
    console.log(`Total: ${DEMO_SPECIFICATION.length} demo specifications evaluated.`);
    console.log(`Created: ${createdCount} | Skipped: ${skippedCount}\n`);
    console.log('🎉 Demo data seeder completed successfully.');
    console.log('======================================================================\n');

    return {
      success: true,
      createdCount,
      skippedCount,
      summary: summaryResults,
    };
  } catch (error) {
    if (inTransaction) {
      try {
        await client.query('ROLLBACK');
        console.error('⚠️ Transaction was rolled back. No database modifications were committed.');
      } catch (rollbackErr) {
        console.error('Error during rollback:', rollbackErr.message);
      }
    }
    console.error('\n❌ Demo data seeder failed:', error.message);
    process.exitCode = 1;
    return {
      success: false,
      error: error.message,
    };
  } finally {
    client.release();
    await pool.end();
  }
}

// Execute directly if invoked from command line
if (require.main === module) {
  seedDemoData();
}

module.exports = { seedDemoData, DEMO_SPECIFICATION };
