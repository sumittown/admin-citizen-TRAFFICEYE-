/**
 * TrafficEye Backend - Server Configuration
 *
 * Centralizes all configuration values read from environment variables.
 */

const config = {
  port: parseInt(process.env.PORT, 10) || 5000,
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    name: process.env.DB_NAME || 'trafficeye',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
  },
  jwtSecret: process.env.JWT_SECRET || 'CHANGE_ME_IN_PRODUCTION',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  routing: {
    baseUrl: process.env.ROUTING_BASE_URL || 'https://router.project-osrm.org',
    timeoutMs: parseInt(process.env.ROUTING_TIMEOUT_MS, 10) || 4000,
    providerName: process.env.ROUTING_PROVIDER_NAME || 'OSRM',
  },
};

module.exports = config;
