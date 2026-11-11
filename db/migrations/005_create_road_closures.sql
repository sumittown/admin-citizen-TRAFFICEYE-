-- Migration 005: Create road_closures table for Smart Navigation & Road Closure Foundation
-- Enables administrative road closures and corridor avoidance
-- Integrates with PostGIS geometry(Geometry, 4326) for spatial intersection queries

CREATE TABLE IF NOT EXISTS road_closures (
    id SERIAL PRIMARY KEY,
    report_id INT REFERENCES reports(id) ON DELETE SET NULL,
    road_name VARCHAR(150) NOT NULL,
    closure_reason TEXT NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'major' 
        CHECK (severity IN ('moderate', 'major', 'critical')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    affected_geometry geometry(Geometry, 4326) NOT NULL,
    buffer_meters INT NOT NULL DEFAULT 30 CHECK (buffer_meters >= 5 AND buffer_meters <= 500),
    created_by INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    activated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    cleared_at TIMESTAMP WITH TIME ZONE NULL,
    cleared_by INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,

    -- Geometry validation: only allow valid LineString or Polygon geometries with SRID 4326
    CONSTRAINT chk_road_closures_geom_type 
        CHECK (GeometryType(affected_geometry) IN ('LINESTRING', 'POLYGON', 'MULTILINESTRING', 'MULTIPOLYGON')),
    CONSTRAINT chk_road_closures_srid 
        CHECK (ST_SRID(affected_geometry) = 4326),
    CONSTRAINT chk_road_closures_valid 
        CHECK (ST_IsValid(affected_geometry))
);

-- Spatial index for sub-millisecond route intersection queries
CREATE INDEX IF NOT EXISTS idx_road_closures_geom ON road_closures USING gist(affected_geometry);

-- Index for fast lookup of active closures
CREATE INDEX IF NOT EXISTS idx_road_closures_active ON road_closures(is_active);

-- Index for report-linked closures
CREATE INDEX IF NOT EXISTS idx_road_closures_report_id ON road_closures(report_id);
