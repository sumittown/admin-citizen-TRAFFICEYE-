import 'package:flutter/foundation.dart';

/// Centralized API endpoint configurations for the TrafficEye backend.
///
/// Supports:
/// - Automatic hostname/IP derivation on Flutter Web (for same Wi-Fi / LAN mobile testing).
/// - Preserves backend port 5000 and `/api` path conventions.
/// - Compile-time `--dart-define=API_BASE_URL=...` and `--dart-define=BACKEND_PORT=...`.
/// - Browser query parameter overrides (`?api=...` or `?api_url=...`).
/// - Programmatic runtime overrides via [overrideBaseUrl] (useful in tests).
/// - Default fallback to `http://localhost:5000/api` for computer access and non-web tests.
class ApiEndpoints {
  ApiEndpoints._();

  static const String _defaultPort = String.fromEnvironment(
    'BACKEND_PORT',
    defaultValue: '5000',
  );
  static const String _envBaseUrl = String.fromEnvironment('API_BASE_URL');

  static String? _customBaseUrl;

  /// Allows programmatic override of the base URL (e.g. for testing or dynamic environment switching).
  static void overrideBaseUrl(String? customUrl) {
    _customBaseUrl = customUrl;
  }

  /// Resets any programmatic override back to dynamic / environment resolution.
  static void resetBaseUrl() {
    _customBaseUrl = null;
  }

  /// Sanitizes an input URL by trimming whitespace, trailing slashes, and ensuring `/api`.
  static String _sanitizeUrl(String url) {
    var sanitized = url.trim();
    while (sanitized.endsWith('/')) {
      sanitized = sanitized.substring(0, sanitized.length - 1);
    }
    if (!sanitized.endsWith('/api')) {
      sanitized = '$sanitized/api';
    }
    return sanitized;
  }

  /// Root URL of backend host (without `/api`), used for static asset URLs like uploads.
  static String get serverHost {
    final base = baseUrl;
    if (base.endsWith('/api')) {
      return base.substring(0, base.length - 4);
    }
    return base;
  }

  /// Base URL for the TrafficEye REST API.
  ///
  /// Resolution priority:
  /// 1. Programmatic override via [overrideBaseUrl]
  /// 2. Compile-time `--dart-define=API_BASE_URL=...`
  /// 3. Query parameter `?api=...` or `?api_url=...` in browser (Flutter Web only)
  /// 4. Dynamic derivation from the current browser page host (Flutter Web only):
  ///    e.g. accessed from `http://192.168.0.101:8080` -> `http://192.168.0.101:5000/api`
  ///         accessed from `http://localhost:8080`     -> `http://localhost:5000/api`
  /// 5. Default fallback: `http://localhost:5000/api`
  static String get baseUrl {
    // 1. Programmatic override
    if (_customBaseUrl != null && _customBaseUrl!.trim().isNotEmpty) {
      return _sanitizeUrl(_customBaseUrl!);
    }

    // 2. Compile-time environment variable
    if (_envBaseUrl.isNotEmpty) {
      return _sanitizeUrl(_envBaseUrl);
    }

    // 3 & 4. Web runtime derivation
    if (kIsWeb) {
      try {
        final currentUri = Uri.base;

        // Check query parameter override: ?api=http://... or ?api_url=http://...
        final queryApi =
            currentUri.queryParameters['api'] ??
            currentUri.queryParameters['api_url'];
        if (queryApi != null && queryApi.trim().isNotEmpty) {
          return _sanitizeUrl(queryApi);
        }

        // Derive from page host if available
        if (currentUri.host.isNotEmpty) {
          final scheme =
              (currentUri.scheme.isNotEmpty &&
                  currentUri.scheme.startsWith('http'))
              ? currentUri.scheme
              : 'http';
          final host = currentUri.host;
          return '$scheme://$host:$_defaultPort/api';
        }
      } catch (_) {
        // Fallback to default if Uri.base cannot be accessed
      }
    }

    // 5. Default fallback (e.g. Flutter tests, local desktop, emulator fallback)
    return 'http://localhost:$_defaultPort/api';
  }

  // --- Auth Endpoints ---
  static String get register => '$baseUrl/auth/register';
  static String get login => '$baseUrl/auth/login';
  static String get me => '$baseUrl/auth/me';

  // --- Report Endpoints ---
  static String get categories => '$baseUrl/reports/categories';
  static String get reports => '$baseUrl/reports';
  static String get myReports => '$baseUrl/reports/me';
  static String get nearbyReports => '$baseUrl/reports/nearby';

  // --- Navigation & Routing Endpoints ---
  static String get directions => '$baseUrl/routes/directions';

  // --- Road Closures Endpoints ---
  static String get closures => '$baseUrl/closures';

  /// Returns endpoint for a single report by ID.
  static String reportById(int id) => '$baseUrl/reports/$id';

  /// Returns endpoint for uploading an image to a report.
  static String reportImage(int id) => '$baseUrl/reports/$id/image';

  /// Helper to convert relative `/uploads/...` paths or legacy localhost URLs to full URLs.
  static String resolveImageUrl(String? relativeOrAbsoluteUrl) {
    if (relativeOrAbsoluteUrl == null || relativeOrAbsoluteUrl.isEmpty) {
      return '';
    }

    // Rewrite legacy or local absolute URLs to current serverHost so images load across LAN
    if (relativeOrAbsoluteUrl.startsWith('http://localhost:5000/')) {
      return relativeOrAbsoluteUrl.replaceFirst(
        'http://localhost:5000',
        serverHost,
      );
    }
    if (relativeOrAbsoluteUrl.startsWith('http://127.0.0.1:5000/')) {
      return relativeOrAbsoluteUrl.replaceFirst(
        'http://127.0.0.1:5000',
        serverHost,
      );
    }

    if (relativeOrAbsoluteUrl.startsWith('http://') ||
        relativeOrAbsoluteUrl.startsWith('https://')) {
      return relativeOrAbsoluteUrl;
    }
    if (!relativeOrAbsoluteUrl.startsWith('/')) {
      return '$serverHost/$relativeOrAbsoluteUrl';
    }
    return '$serverHost$relativeOrAbsoluteUrl';
  }
}
