# TrafficEye — Traffic & Road Hazard Reporter

**TrafficEye** is a decentralized, citizen-centric platform designed to empower citizens to report urban road hazards (such as potholes, malfunctioning traffic lights, road accidents, and street blockages) directly to municipal authorities. Authorities triage, map, and manage the complete issue lifecycle from submission through resolution via a web administration dashboard.

This project implements a full production-style 3-tier architecture:
- **Mobile/Web Citizen Client:** Flutter (Dart)
- **Administrative Web Portal:** React (Vite SPA + Leaflet Maps)
- **Application Server:** Node.js + Express.js REST API
- **Spatial Relational Geodatabase:** PostgreSQL with PostGIS extension (SRID 4326)

---

## 🏛️ System Architecture

```text
┌─────────────────────────┐          ┌───────────────────────────┐
│  Flutter Citizen App    │          │   React Admin Dashboard   │
│  (Mobile & Chrome Web)  │          │   (Vite + Leaflet Map)    │
└────────────┬────────────┘          └─────────────┬─────────────┘
             │                                     │
             │ HTTP / JSON / Multipart             │ HTTP / JSON
             │ Bearer JWT                          │ Bearer JWT (Role: admin)
             ▼                                     ▼
     ┌───────────────────────────────────────────────────┐
     │           Express.js REST API (Port 5000)         │
     │      Auth · Multer Uploads · Admin · Citizen      │
     └─────────────┬───────────────────────────┬─────────┘
                   │                           │
          Local Static Disk              SQL / Spatial Queries
          (/uploads/ directory)          (ST_DWithin, ST_MakePoint)
                   │                           │
                   ▼                           ▼
          ┌─────────────────┐        ┌────────────────────────────┐
          │  Media Assets   │        │   PostgreSQL + PostGIS     │
          │  (Max 5MB/file) │        │   (trafficeye, Port 5432)  │
          └─────────────────┘        └────────────────────────────┘
```

---

## 🛠️ Technology Stack

| Layer | Component | Version / Specification | Rationale |
| :--- | :--- | :--- | :--- |
| **Citizen Client** | Flutter / Dart | Flutter 3.19+ | Single codebase for cross-platform Android, iOS, and Web. |
| **Admin Dashboard** | React + Vite | React 19, Vite 8, Leaflet 1.9 | Responsive SPA with interactive geographic mapping. |
| **Backend API** | Node.js + Express | Express 5, Multer 2, JWT, Bcrypt | Lightweight, asynchronous REST API with file upload handling. |
| **Database** | PostgreSQL | PostgreSQL 13+ | ACID-compliant relational SQL database. |
| **Spatial Engine** | PostGIS Extension | PostGIS 3.6+ | Spatial data types (`POINT`, SRID 4326) and distance calculations. |

---

## 📁 Repository Structure

```text
TrafficEye/
├── backend/                  # Node.js + Express REST API server
│   ├── src/
│   │   ├── config/           # Database pool & environment configs
│   │   ├── controllers/      # Auth, Reports, Admin request handlers
│   │   ├── middleware/       # JWT auth & Multer upload middleware
│   │   ├── routes/           # REST endpoint route declarations
│   │   ├── services/         # Business logic and SQL/PostGIS queries
│   │   └── app.js            # Express app entrypoint (Port 5000)
│   ├── public/uploads/       # Local image upload storage
│   ├── package.json          # Backend dependencies & run scripts
│   └── .env.example          # Backend environment variable template
│
├── admin-dashboard/          # React + Vite administration web application
│   ├── src/
│   │   ├── api/              # Axios HTTP client with auth interceptors
│   │   ├── components/       # Layout, ProtectedRoute, ReportsMap (Leaflet)
│   │   ├── context/          # AuthContext for role-based session state
│   │   ├── pages/            # LoginPage, DashboardPage, ReportsPage, ReportDetailPage, MapPage
│   │   └── App.jsx           # App routing with protected admin layouts
│   ├── package.json          # Frontend dependencies & build scripts
│   └── vite.config.js        # Vite config with /api & /uploads reverse proxies
│
├── citizen-app/              # Flutter mobile & web application
│   ├── lib/
│   │   ├── core/             # Theme, network client, token storage, GPS detector
│   │   ├── models/           # Category, Report, StatusHistory, User data models
│   │   ├── routes/           # Centralized route table & dynamic generator
│   │   ├── screens/          # Login, Register, Home, CreateReport, MyReports, ReportDetail
│   │   ├── services/         # AuthService & ReportsService
│   │   └── main.dart         # Flutter application root
│   ├── test/                 # Widget, unit, and GPS/picker integration test suites
│   └── pubspec.yaml          # Flutter dependencies & assets declaration
│
├── db/
│   └── migrations/           # SQL migration scripts
│       ├── 001_initial_schema.sql
│       ├── 002_seed_categories.sql
│       ├── 003_add_phone_to_users.sql
│       └── 004_add_remarks_to_status_history.sql
│
├── docs/                     # Engineering design specifications
│   ├── PROJECT_BRIEF.md      # Functional & architectural specifications
│   └── DATABASE.md           # Entity relationship diagrams and schema docs
│
├── scripts/                  # Automated maintenance & validation tools
│   └── verify_db.js          # PostgreSQL & PostGIS integrity checker
│
├── README.md                 # Project root documentation (this file)
└── package.json              # Root verification script runner
```

---

## ⚙️ Environment Configuration

### Safe Environment Variable Guidelines
- **Never commit `.env` files** containing real database credentials or production JWT secrets to version control.
- Use `.env.example` templates to configure local developer instances.

### 1. Database & Root Configuration (`.env`)
Create `.env` in the project root:
```ini
DB_HOST=localhost
DB_PORT=5432
DB_NAME=trafficeye
DB_USER=postgres
DB_PASSWORD=your_local_postgres_password
```

### 2. Backend Configuration (`backend/.env`)
Create `backend/.env`:
```ini
DB_HOST=localhost
DB_PORT=5432
DB_NAME=trafficeye
DB_USER=postgres
DB_PASSWORD=your_local_postgres_password
PORT=5000

# Authentication (Change in production)
JWT_SECRET=your_secure_development_jwt_secret_key
JWT_EXPIRES_IN=7d
```

---

## 🚀 Setup & Execution Guide

### Step 1: Database Setup & Migrations

1. Ensure PostgreSQL is installed and running locally on port `5432`.
2. Connect to PostgreSQL and create the database:
   ```sql
   CREATE DATABASE trafficeye;
   ```
3. Run the SQL migrations in order:
   - `db/migrations/001_initial_schema.sql` (Creates extensions, tables, PostGIS indices)
   - `db/migrations/002_seed_categories.sql` (Seeds 7 core hazard categories)
   - `db/migrations/003_add_phone_to_users.sql` (Adds phone number support)
   - `db/migrations/004_add_remarks_to_status_history.sql` (Adds admin remarks column)

4. Verify database and PostGIS spatial extension health:
   ```bash
   node scripts/verify_db.js
   ```

---

### Step 2: Backend REST API Server

1. Open a terminal and navigate to the backend directory:
   ```bash
   cd backend
   npm install
   ```
2. Start the API server:
   ```bash
   # Development mode with auto-reload:
   npm run dev

   # Or standard execution:
   npm start
   ```
3. Confirm server health at:
   - Health Check: `http://localhost:5000/api/health`
   - Upload Directory: `http://localhost:5000/uploads/`

---

### Step 3: Admin Web Dashboard

1. Open a second terminal and navigate to the admin dashboard directory:
   ```bash
   cd admin-dashboard
   npm install
   ```
2. Start the Vite development server:
   ```bash
   npm run dev
   ```
3. Open your browser to `http://localhost:3000`:
   - Admin routes are automatically protected; unauthenticated requests redirect to `/login`.
   - Log in with your configured admin credentials (e.g., `admin@trafficeye.com`).

---

### Step 4: Citizen Mobile/Web Application

1. Open a third terminal and navigate to the citizen app directory:
   ```bash
   cd citizen-app
   flutter pub get
   ```
2. Run on your desired target platform:
   - **Chrome Web:**
     ```bash
     flutter run -d chrome
     ```
   - **Android Emulator:**
     Ensure `ApiEndpoints.baseUrl` is configured to `http://10.0.2.2:5000/api`, then run:
     ```bash
     flutter run
     ```
   - **Physical Device:**
     Configure `ApiEndpoints.baseUrl` to your developer machine's local LAN IP: `http://<YOUR_LAN_IP>:5000/api`.

---

## 🧪 Verification & Test Suites

### 1. Database & Spatial Index Checks
```bash
node scripts/verify_db.js
```
*Validates connection, PostGIS v3.6 extension, table schemas, seed categories, and spatial queries (`ST_DWithin`, `ST_Distance`).*

### 2. Backend Automated Test Suites
Run from within `backend/`:
```bash
# Authentication & Role Tests:
node test_auth_api.js

# Citizen Scoping & Ownership Tests:
node test_citizen_api.js

# Admin Management & Status Transitions Tests:
node test_admin_api.js
```

### 3. Frontend Validation Suites
Run from within `admin-dashboard/`:
```bash
# Production Bundle Build:
npm run build
```

Run from within `citizen-app/`:
```bash
# Flutter Static Analysis:
flutter analyze

# Widget & Unit Test Suites:
flutter test
```

---

## 🔄 End-to-End Workflow Verification

TrafficEye implements a complete, closed-loop incident management lifecycle:

```text
[Citizen] Register & Login -> Acquired JWT Token
    │
    ▼
[Citizen] Create Report -> Selects Category + Inputs Description + Auto-fetches GPS
    │
    ▼
[Citizen] Attach Photo -> Uploads binary JPEG/PNG (Multipart to /api/reports/:id/image)
    │
    ▼
[Citizen] Personal Dashboard -> Displays report with badge "Pending"
    │
    ▼
[Admin] Web Dashboard -> Views incident in real-time table & Leaflet interactive map
    │
    ▼
[Admin] Workflow Action -> Transitions status (e.g., "Under Review" -> "In Progress")
                           Appends official remarks to audit log via SQL transaction
    │
    ▼
[Citizen] Incident Timeline -> Displays live progress tracker with remarks & admin timestamps
```

---

## 🔒 Security & System Constraints

- **Password Storage:** All passwords hashed using `bcryptjs` with salt rounds before database persistence.
- **Role-Based Access Control:** REST routes guarded with JWT verification. Citizen endpoints enforce report ownership; admin endpoints verify `role === 'admin'`.
- **Media Upload Safeguards:** File uploads restricted to valid image mime-types (JPEG, PNG, WEBP) and strictly capped at 5MB per upload.
- **Geographic Precision:** GPS coordinates stored natively as PostGIS geometry points under SRID 4326 (`POINT(longitude latitude)`).
- **Audit Integrity:** All status transitions executed in atomic database transaction blocks (`BEGIN` ... `COMMIT`), guaranteeing synchronization between report state and history audit logs.
