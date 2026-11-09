# Project Brief: Traffic Issue Reporter (TrafficEye)

This document outlines the detailed system design, specifications, and planning details for **TrafficEye**, a community-driven Traffic Issue Reporter application. It is designed as a practical and robust second-year undergraduate engineering project.

---

## 1. Project Overview
**TrafficEye** is a decentralized, citizen-centric platform consisting of a mobile application, a backend API service, and an administrative web dashboard. The system enables citizens to report local road and traffic hazards (such as potholes, malfunctioning signals, accidents, and blockages) directly to the municipal or traffic authorities. 

Administrators can view these reports via a web interface, check the geolocation on a map, verify details, and manage the lifecycle of each issue from submission through resolution.

---

## 2. Problem Statement
Municipal authorities and traffic departments in developing urban areas often lack efficient, real-time mechanisms for identifying local road infrastructure failures and traffic hazards. 

Currently, reporting relies on manual inspections, phone calls, or social media posts. This leads to:
* Delayed detection of hazards (e.g., open potholes, broken traffic lights).
* Poor communication between citizens and urban local bodies.
* Lack of transparency regarding if, when, and how reported issues are being resolved.
* Loss of precise geographic locations of issues, making dispatching repair crews difficult.

---

## 3. Problem Definition
The project addresses the workflow gap between municipal departments and the general public by solving three core problems:
1. **Inefficient Reporting Channels:** Citizens lack a structured, friction-free interface to log reports with visual proof and precise coordinates.
2. **Poor Geolocation Mapping:** Traditional text complaints describe locations ambiguously (e.g., "near the big tree on MG Road"). Repair personnel waste hours searching for the exact issue site.
3. **Lack of Accountability:** Citizens have no visibility into the workflow status, leading to distrust in public utility response times.

---

## 4. Objectives
* **Develop a Citizen Mobile Application** using Flutter to allow easy registration, issue reporting with photos, automatic GPS logging, and report status tracking.
* **Develop a React Admin Web Dashboard** for authorities to view incoming issues, display geographical distribution on a map, filter by category, and update resolution states.
* **Build a Secure, Scalable Backend REST API** using Node.js and Express to handle user authentication, file uploads, and CRUD operations.
* **Implement a Relational Geodatabase** using PostgreSQL and PostGIS to handle standard relational tables alongside spatial database queries (e.g., mapping geographic coordinates).

---

## 5. Target Users
1. **Daily Commuters and Citizens:** Individuals who navigate urban roads and want to report issues to improve road safety and traffic flow.
2. **Municipal & Traffic Administrators:** Department heads, site engineers, or support staff responsible for triaging complaints and dispatching repair teams.

---

## 6. User Roles

### A. Citizen (Reporter)
* **Access Level:** Mobile App client.
* **Capabilities:** 
  * Self-register and login.
  * Report traffic/road issues.
  * Capture/upload photos.
  * Auto-fetch or select GPS coordinates.
  * View their own submitted history and real-time statuses.

### B. Administrator (Authority)
* **Access Level:** Web Dashboard client.
* **Capabilities:**
  * Secure admin login.
  * View all submitted reports (global dashboard).
  * Filter/sort reports by status, category, date, and geographic region.
  * Access details (view uploaded photos and coordinates plotted on an interactive map).
  * Update issue status (e.g., transition from "Pending" -> "Under Review" -> "Resolved" or "Rejected").
  * Add internal remarks or resolution summaries to the report.

---

## 7. Core Features

### Citizen Mobile App (Flutter)
1. **User Authentication:** Email and password registration, login, and token-based session persistence.
2. **Interactive Issue Submission Form:**
   * **Category Dropdown:** Selection of pre-defined categories:
     * *Potholes*
     * *Traffic jams*
     * *Road accidents*
     * *Illegal parking*
     * *Broken traffic signals*
     * *Road blockages*
     * *Other road-related issues*
   * **Description Box:** Text field for context details.
   * **Photo Capture/Upload:** Support for camera capture or gallery selection.
   * **GPS Capture:** Automatic fetch of current coordinates using the device GPS module.
3. **My Reports Dashboard:** A clean list view of reports logged by the current user.
4. **Status Tracker:** Visual timeline representation showing current status:
   * 🟡 `Pending` (Submitted, awaiting verification)
   * 🔵 `Under Review` (Assigned to department/inspection team)
   * 🟢 `Resolved` (Fix completed, photo updated/verified)
   * 🔴 `Rejected` (Invalid, duplicate, or spam)

### Admin Web Dashboard (React)
1. **Secure Admin Login:** Standard credentials-based portal.
2. **Consolidated Incident Feed:** Grid/list of all reports categorized by severity, date, and status.
3. **Map Integration View:** Interactive map showing pinpointed flags of reports using leaflet or mapbox.
4. **Detail Panel:** Complete breakdown of reports (enlarged image, reporter profile, coordinates, timeline log).
5. **Workflow Actions:** Dropdown to modify status along with text inputs for administrative notes.

---

## 8. Technology Stack

| Layer | Technology | Rationale for 2nd Year Project |
| :--- | :--- | :--- |
| **Mobile App (Citizen)** | Flutter (Dart) | Single codebase for cross-platform support (Android/iOS) with rich UI components out of the box. |
| **Web App (Admin)** | React.js (HTML, CSS) | Industry standard component-based library. High compatibility with interactive mapping libraries (Leaflet). |
| **Backend API** | Node.js + Express.js | Easy to learn, quick setup for RESTful APIs, excellent JSON handling, and large ecosystem (`pg`, `multer` for files). |
| **Database** | PostgreSQL | Robust, ACID-compliant relational SQL database. |
| **Spatial Extension** | PostGIS | Essential standard for handling geographic objects. Enables efficient spatial queries (e.g., distance calculations, spatial intersections) directly within SQL. |

---

## 9. Proposed System Architecture

A classic three-tier architecture is proposed for this system.

```mermaid
graph TD
    subgraph Client Layer
        A[Flutter Mobile App - Citizen]
        B[React Web App - Admin]
    end

    subgraph Application Server Layer
        C[Express REST API - Node.js]
        D[File Storage / Public Uploads Folder]
    end

    subgraph Database Layer
        E[(PostgreSQL DB + PostGIS)]
    end

    A -->|HTTPS / JSON / Multipart| C
    B -->|HTTPS / JSON| C
    C -->|SQL Queries / Spatial Queries| E
    C -->|Save Media Files| D
```

### Architecture Summary:
1. **Presentation Layer:** The mobile application (Flutter) and admin portal (React) consume JSON resources from the centralized REST server. File uploads are performed via standard multipart form data.
2. **Business Logic Layer:** The Node/Express server validates requests, handles authentication tokens (JWT), saves physical images to a local static public folder (to avoid cloud expenses/complexity), and translates actions into SQL queries.
3. **Data Tier:** PostgreSQL houses core application state tables. Spatial operations (like sorting issues by distance or plotting boundaries) are offloaded to PostGIS data types (`GEOMETRY`).

---

## 10. Initial Database Entities

The database will contain three primary tables. Geolocation will be stored using PostGIS `geometry(Point, 4326)`.

```mermaid
erDiagram
    USERS ||--o{ REPORTS : "creates"
    USERS {
        int id PK
        string email UK
        string password_hash
        string full_name
        string role "citizen | admin"
        timestamp created_at
    }
    REPORTS ||--o{ STATUS_LOGS : "logs status transitions"
    REPORTS {
        int id PK
        int reporter_id FK
        string title
        string description
        string category
        string photo_url
        geometry location "PostGIS Point SRID 4326"
        string status "pending | under_review | resolved | rejected"
        timestamp created_at
        timestamp updated_at
    }
    STATUS_LOGS {
        int id PK
        int report_id FK
        int changed_by_admin_id FK
        string previous_status
        string new_status
        string remarks
        timestamp created_at
    }
```

### Table Schemas:

#### `users`
* `id` (SERIAL PRIMARY KEY)
* `email` (VARCHAR(255) UNIQUE NOT NULL)
* `password_hash` (VARCHAR(255) NOT NULL)
* `full_name` (VARCHAR(100) NOT NULL)
* `role` (VARCHAR(20) NOT NULL DEFAULT 'citizen') -- e.g., 'citizen' or 'admin'
* `created_at` (TIMESTAMP DEFAULT CURRENT_TIMESTAMP)

#### `reports`
* `id` (SERIAL PRIMARY KEY)
* `reporter_id` (INT REFERENCES users(id) ON DELETE CASCADE)
* `category` (VARCHAR(50) NOT NULL) -- Pothole, Traffic Jam, etc.
* `description` (TEXT NOT NULL)
* `photo_url` (VARCHAR(500) NULL) -- Local path to image on server
* `location` (geometry(Point, 4326) NOT NULL) -- PostGIS geometry column for coordinates (WGS 84 projection)
* `status` (VARCHAR(30) DEFAULT 'pending') -- pending, under_review, resolved, rejected
* `created_at` (TIMESTAMP DEFAULT CURRENT_TIMESTAMP)
* `updated_at` (TIMESTAMP DEFAULT CURRENT_TIMESTAMP)

#### `status_logs`
* `id` (SERIAL PRIMARY KEY)
* `report_id` (INT REFERENCES reports(id) ON DELETE CASCADE)
* `changed_by_admin_id` (INT REFERENCES users(id) ON DELETE SET NULL)
* `previous_status` (VARCHAR(30))
* `new_status` (VARCHAR(30) NOT NULL)
* `remarks` (TEXT) -- Admin notes explaining the status change
* `created_at` (TIMESTAMP DEFAULT CURRENT_TIMESTAMP)

---

## 11. API Requirements

The REST API will utilize JSON for communication, except for report submission which requires `multipart/form-data` to handle file uploads. JWT tokens passed in the `Authorization: Bearer <TOKEN>` header will authenticate users.

### Authentication Endpoints
* **`POST /api/auth/register`**
  * Description: Register a new citizen/admin user.
  * Request Body: `email`, `password`, `full_name`, `role` (optional, default 'citizen')
  * Response: `201 Created` with success message and JWT token.
* **`POST /api/auth/login`**
  * Description: Authenticate and log in.
  * Request Body: `email`, `password`
  * Response: `200 OK` with user details and JWT token.

### Citizen Endpoints (Requires User Authentication)
* **`POST /api/reports`**
  * Description: Create a new traffic report.
  * Request Content-Type: `multipart/form-data`
  * Parameters: `category`, `description`, `latitude`, `longitude`, `image` (binary file)
  * Response: `201 Created` with report details.
* **`GET /api/reports/me`**
  * Description: Fetch reports logged by the logged-in citizen.
  * Response: `200 OK` with array of reports.

### Admin Endpoints (Requires Admin Role Verification)
* **`GET /api/admin/reports`**
  * Description: Fetch all reports submitted in the system.
  * Query Parameters: `status`, `category` (optional filters)
  * Response: `200 OK` with array of all reports including reporter name.
* **`GET /api/admin/reports/:id`**
  * Description: Fetch detailed info of a single report, including its transition logs.
  * Response: `200 OK` with detailed report object and history array.
* **`PATCH /api/admin/reports/:id/status`**
  * Description: Update report status (e.g., transition state, resolve, or reject).
  * Request Body: `status`, `remarks`
  * Response: `200 OK` with updated report state and status log details.

---

## 12. Functional Requirements

### 12.1 Citizen Module
* **FR-1:** Users must register with a valid, unique email address and a password of at least 6 characters.
* **FR-2:** Users must be able to log in to obtain a secure JSON Web Token (JWT) that authorizes subsequent requests.
* **FR-3:** Mobile users must capture or choose an image, which is compressed and sent to the server.
* **FR-4:** The mobile client must fetch current coordinates from the device's GPS hardware automatically.
* **FR-5:** Submission must require a non-empty description and category.
* **FR-6:** Citizens must only be able to view their own reports.

### 12.2 Admin Dashboard Module
* **FR-7:** Admin dashboard must require credentials verification to prevent public access.
* **FR-8:** Admins must see all reports plotted as coordinates on a map UI.
* **FR-9:** Admins must be able to filter the reports list by status (Pending, Under Review, Resolved, Rejected).
* **FR-10:** Admins must be able to click on a report to view details, including image download, exact coordinates, and reporter details.
* **FR-11:** Admins must be able to submit a status update with optional comments which are appended to the report timeline logs.

---

## 13. Non-Functional Requirements

* **Security:**
  * Password values must be hashed before database storage using `bcrypt`.
  * API endpoints must be protected using JWT. Unauthorized endpoints must return `401 Unauthorized` / `403 Forbidden` status.
* **Usability:**
  * Flutter app must be intuitive and clean, allowing a report submission within 3 clicks from launch.
  * Admin dashboard must render dynamically on varying desktop screens (responsive grid system).
* **Performance:**
  * Media upload sizes should be capped at 5MB, with mobile client preprocessing/downscaling images before upload to save bandwidth.
  * API response time for fetching reports should be less than 500ms under simulated usage.
* **Reliability:**
  * Database integrity must be maintained using transaction blocks for status updates (ensuring both status change and log entries write successfully).

---

## 14. Project Constraints

* **Cost & Scope Constraints:** The project should avoid reliance on paid cloud systems (such as AWS, Google Maps API, or paid file stores). Local file storage, OpenStreetMap via Leaflet, and standard PostgreSQL hosting must be utilized.
* **No Advanced Orchestration:** Advanced tooling such as task queues (Celery/BullMQ), cache layers (Redis), and ML/AI auto-categorization are out of scope to keep the project suitable for second-year engineering expectations.
* **Deployment/Testing environment:** The application should run locally on a developer machine using localhost configurations (e.g., React on port 3000, API on port 5000, PostgreSQL on port 5432).

---

## 15. Future Scope

* **Automatic Duplicate Detection:** Implement clustering queries using PostGIS to check if reports with the same category are logged within a 15-meter radius, auto-flagging duplicates.
* **Push Notifications:** Alert citizens via mobile push notifications when an admin changes the status of their reported issue.
* **Citizen Leaderboard:** A simple scoring system encouraging civic engagement by awarding points when reports are marked as "Resolved" (Gamification).
* **AI Image Classification:** Use Computer Vision models to verify if the uploaded photo actually matches the selected category (e.g., detecting if a picture has a pothole).

---

## 16. Definition of Done (DoD)

A feature or milestone is considered "Done" when:
1. **Clean Code & Formatting:** Source code is formatted, clean of debug console logs, and passes lint rules.
2. **Database Integrity:** Database migrations exist, and PostGIS queries execute correctly without locks.
3. **API Validation:** All REST API endpoints return appropriate status codes (200, 201, 400, 401, 500) and structured JSON responses.
4. **Integration Completed:** The Flutter client and React Admin portal can successfully exchange data with the Express server.
5. **Local Verification:** End-to-end user flows (User Registration -> Report Submission with coordinates/photo -> Admin status change -> User tracking updates) verified on local execution.
6. **Documentation Updated:** Core files and setup instructions documented clearly in `README.md`.
