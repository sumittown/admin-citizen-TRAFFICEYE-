# Database Specification & Schema Documentation

This document describes the schema design, tables, constraints, spatial setup, and migrations process for the **Traffic Issue Reporter (TrafficEye)** database.

---

## 1. Relational Entity Schema

The database uses PostgreSQL with the **PostGIS** extension to enable location-aware operations. The structure contains four primary tables to manage users, category metadata, citizen reports, and audit trails of status updates.

```mermaid
erDiagram
    users ||--o{ reports : "submits"
    users ||--o{ report_status_history : "updates"
    categories ||--o{ reports : "classifies"
    reports ||--o{ report_status_history : "tracks"

    users {
        int id PK
        string name
        string email UK
        string password_hash
        string phone UK "nullable"
        string role "citizen | admin"
        timestamp created_at
        timestamp updated_at
    }

    categories {
        int id PK
        string name UK
        string description
        timestamp created_at
    }

    reports {
        int id PK
        int user_id FK
        int category_id FK
        string description
        string image_url
        geometry location "POINT(4326)"
        string status "pending | under_review | in_progress | resolved | rejected"
        timestamp created_at
        timestamp updated_at
    }

    report_status_history {
        int id PK
        int report_id FK
        string status
        int changed_by FK
        timestamp changed_at
    }
```

---

## 2. Table Schemas & Dictionary

### A. `users` Table
Stores authentication and profile information for citizens and administrators.
* **`id`** (`SERIAL`, Primary Key): Auto-incremented unique identifier.
* **`name`** (`VARCHAR(100)`, Not Null): Profile/Full name of the user.
* **`email`** (`VARCHAR(255)`, Unique, Not Null): Email address used for authentication.
* **`password_hash`** (`VARCHAR(255)`, Not Null): Bcrypt-hashed password.
* **`phone`** (`VARCHAR(20)`, Unique, Nullable): Optional phone number for contact. Supports international formats (e.g., `+91-9876543210`). Added in migration `003`.
* **`role`** (`VARCHAR(20)`, Default `'citizen'`, Not Null): Access permissions control. Handled via check constraint: `CHECK (role IN ('citizen', 'admin'))`.
* **`created_at`** (`TIMESTAMP WITH TIME ZONE`, Default `CURRENT_TIMESTAMP`): Record creation timestamp.
* **`updated_at`** (`TIMESTAMP WITH TIME ZONE`, Default `CURRENT_TIMESTAMP`): Last updated timestamp.

### B. `categories` Table
Stores classification metadata for issue categorization (e.g., Pothole, Accident).
* **`id`** (`SERIAL`, Primary Key): Auto-incremented unique identifier.
* **`name`** (`VARCHAR(100)`, Unique, Not Null): Standard label of the issue type.
* **`description`** (`TEXT`, Nullable): Summary explaining the type of issues mapped here.
* **`created_at`** (`TIMESTAMP WITH TIME ZONE`, Default `CURRENT_TIMESTAMP`): Creation timestamp.

### C. `reports` Table
Stores issue details submitted by citizens, including GPS data and progress status.
* **`id`** (`SERIAL`, Primary Key): Auto-incremented unique identifier.
* **`user_id`** (`INT`, Not Null, Foreign Key -> `users(id)`): Reference to the citizen who filed the report. Deletes cascade if a user deletes their account.
* **`category_id`** (`INT`, Not Null, Foreign Key -> `categories(id)`): Issue classification. Prevent deleting a category if active reports reference it (`ON DELETE RESTRICT`).
* **`description`** (`TEXT`, Not Null): Citizen-written explanation of the hazard.
* **`image_url`** (`VARCHAR(500)`, Nullable): File path or URL to the uploaded image stored locally.
* **`location`** (`geometry(Point, 4326)`, Not Null): Spatial coordinate object storing longitude and latitude.
* **`status`** (`VARCHAR(30)`, Default `'pending'`, Not Null): Lifecycle progress. Handled via check constraint: `CHECK (status IN ('pending', 'under_review', 'in_progress', 'resolved', 'rejected'))`.
* **`created_at`** (`TIMESTAMP WITH TIME ZONE`, Default `CURRENT_TIMESTAMP`): Timestamp of submission.
* **`updated_at`** (`TIMESTAMP WITH TIME ZONE`, Default `CURRENT_TIMESTAMP`): Timestamp of last modification.

### D. `report_status_history` Table
An audit log that preserves status transitions of reports over time for timeline rendering and accountability.
* **`id`** (`SERIAL`, Primary Key): Auto-incremented unique identifier.
* **`report_id`** (`INT`, Not Null, Foreign Key -> `reports(id)`): Reference to the modified report. Deletes cascade.
* **`status`** (`VARCHAR(30)`, Not Null): Target status. Handled via check constraint: `CHECK (status IN ('pending', 'under_review', 'in_progress', 'resolved', 'rejected'))`.
* **`changed_by`** (`INT`, Nullable, Foreign Key -> `users(id)`): Reference to the Administrator who approved the state change. If an admin account is deleted, the log persists (`ON DELETE SET NULL`).
* **`changed_at`** (`TIMESTAMP WITH TIME ZONE`, Default `CURRENT_TIMESTAMP`): Timestamp when state was changed.

---

## 3. Geographic Data & GPS Coordinates Storage

To handle coordinates accurately, we enable **PostGIS**, which is PostgreSQL's spatial database extension.

### SRID 4326 (WGS 84)
GPS locations are stored using the standard **WGS 84 Coordinate System** (SRID `4326`). This is the same system used by GPS hardware, Flutter geolocation packages (e.g. `geolocator`), and map systems (e.g. Leaflet / OpenStreetMap).

### Geolocation Storage Format
Coordinates are saved in the `location` column as a spatial `POINT` geometry type:
```sql
location geometry(Point, 4326) NOT NULL
```
*Note: PostGIS follows the `POINT(Longitude Latitude)` sequence for coordinates. (Be careful: longitude comes first in GIS specifications!)*

### Sample Inserting Query:
To insert coordinates of latitude `12.9716` and longitude `77.5946` (Bengaluru, India):
```sql
INSERT INTO reports (user_id, category_id, description, location) 
VALUES (1, 1, 'Pothole on the main road', ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326));
-- Or using Well-Known Text (WKT):
-- ST_GeomFromText('POINT(77.5946 12.9716)', 4326)
```

### Basic Proximity/Nearby Search Query:
To retrieve reports within a 5-kilometer (5000 meters) radius of a user at longitude `77.59` and latitude `12.97`:
```sql
SELECT id, description, ST_AsText(location) as coordinates,
       ST_Distance(location::geography, ST_MakePoint(77.59, 12.97)::geography) as distance_meters
FROM reports
WHERE ST_DWithin(location::geography, ST_MakePoint(77.59, 12.97)::geography, 5000)
ORDER BY distance_meters ASC;
```

---

## 4. Report Status Transition Flow

Reports transition through a defined lifecycle managed by administrators:

```mermaid
stateDiagram-v2
    [*] --> pending : Citizen Submits Report
    pending --> under_review : Admin opens/inspects details
    pending --> rejected : Admin marks as Spam/Duplicate
    under_review --> in_progress : Admin dispatches crew
    under_review --> rejected : Admin marks as Invalid
    in_progress --> resolved : Maintenance completed & verified
    in_progress --> rejected : Issue couldn't be addressed (or invalid)
    resolved --> [*]
    rejected --> [*]
```

### Actions:
* **Pending:** Default state upon creation.
* **Under Review:** Administrator is actively reviewing the report.
* **In Progress:** Issues assigned to utility crews for resolution.
* **Resolved:** Verification of fix completed (issue closed successfully).
* **Rejected:** Spam, duplicates, or non-actionable reports (issue closed unsuccessfully).

---

## 5. Indexes for Query Performance

To ensure fast search queries in regional reporting and dashboards, database indexes are set up in `001_initial_schema.sql`:

1. **`idx_reports_location` (GIST Index):** Speeds up geographic queries such as finding nearby reports, boundaries bounding boxes, and clustering markers.
2. **`idx_reports_user_id` (B-Tree Index):** Speeds up fetching historical reports for individual citizens.
3. **`idx_reports_status` (B-Tree Index):** Speeds up dashboards displaying stats grouped by progress statuses.
4. **`idx_status_history_report_id` (B-Tree Index):** Speeds up retrieving the chronological status audit timeline of a specific report.

---

## 6. How to Run Migrations

### Method A: Raw SQL (Recommended for Direct Administration)
If using standard database management tools (such as pgAdmin, DBeaver, or command-line utilities):
1. Create a database named `trafficeye` in PostgreSQL.
2. Run the SQL files in order:
   * **`db/migrations/001_initial_schema.sql`**
   * **`db/migrations/002_seed_categories.sql`**
   * **`db/migrations/003_add_phone_to_users.sql`**

### Method B: Verification Script (Automated Node.js Script)
We provide an automated verification node script inside the `/scripts` directory. To run it:
1. Navigate to the project root directory.
2. Make sure PostgreSQL is running.
3. Set your connection details in your terminal session or create a `.env` configuration file:
   * `PGUSER` (Default: `postgres`)
   * `PGPASSWORD` (Default: `postgres`)
   * `PGHOST` (Default: `localhost`)
   * `PGPORT` (Default: `5432`)
   * `PGDATABASE` (Default: `trafficeye`)
4. Run the script:
   ```bash
   node scripts/verify_db.js
   ```
