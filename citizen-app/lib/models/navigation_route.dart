/// TrafficEye Citizen App — Navigation Route Model
///
/// Encapsulates the response from GET /api/routes/directions:
/// - Route availability status (routeAvailable)
/// - Distance in meters and formatted display (km/m)
/// - Estimated duration in seconds and formatted display (mins/hours)
/// - Routing engine provider (OSRM / configured provider)
/// - Alternative route flag (isAlternative: true if detour circumvented closures)
/// - PostGIS verified checked closures count
/// - Closure warnings & safety advisories
/// - GeoJSON LineString coordinates [[lng, lat], ...]
/// - Zero artificial or fabricated geometry
class NavigationRoute {
  final bool success;
  final bool routeAvailable;
  final String? message;
  final String? errorCode;
  final double? distanceMeters;
  final double? durationSeconds;
  final String? provider;
  final bool isAlternative;
  final List<List<double>> coordinates;
  final List<String> warnings;
  final int checkedClosures;

  const NavigationRoute({
    required this.success,
    required this.routeAvailable,
    this.message,
    this.errorCode,
    this.distanceMeters,
    this.durationSeconds,
    this.provider,
    this.isAlternative = false,
    this.coordinates = const [],
    this.warnings = const [],
    this.checkedClosures = 0,
  });

  /// Factory to deserialize backend response from GET /api/routes/directions
  factory NavigationRoute.fromJson(Map<String, dynamic> json) {
    final success = json['success'] == true;
    final routeAvailable = json['routeAvailable'] == true;
    final message = json['message'] as String?;
    final errorCode = (json['error'] ?? json['errorCode']) as String?;
    final checkedClosures = (json['checkedClosures'] as num?)?.toInt() ?? 0;

    // Parse warnings
    final rawWarnings = json['warnings'];
    final List<String> warnings = [];
    if (rawWarnings is List) {
      for (final w in rawWarnings) {
        if (w != null) warnings.add(w.toString());
      }
    }

    // Parse route payload if present
    final routeObj = json['route'];
    double? distanceMeters;
    double? durationSeconds;
    String? provider;
    bool isAlternative = false;
    final List<List<double>> coordinates = [];

    if (routeObj is Map<String, dynamic>) {
      distanceMeters = (routeObj['distanceMeters'] as num?)?.toDouble();
      durationSeconds = (routeObj['durationSeconds'] as num?)?.toDouble();
      provider = routeObj['provider']?.toString();
      isAlternative = routeObj['alternative'] == true;

      // Extract coordinates from GeoJSON LineString
      final geometry = routeObj['geometry'];
      if (geometry is Map<String, dynamic>) {
        final rawCoords = geometry['coordinates'];
        if (rawCoords is List) {
          for (final pt in rawCoords) {
            if (pt is List && pt.length >= 2) {
              final lng = (pt[0] as num?)?.toDouble();
              final lat = (pt[1] as num?)?.toDouble();
              if (lng != null && lat != null) {
                coordinates.add([lng, lat]);
              }
            }
          }
        }
      }
    }

    return NavigationRoute(
      success: success,
      routeAvailable: routeAvailable,
      message: message,
      errorCode: errorCode,
      distanceMeters: distanceMeters,
      durationSeconds: durationSeconds,
      provider: provider,
      isAlternative: isAlternative,
      coordinates: coordinates,
      warnings: warnings,
      checkedClosures: checkedClosures,
    );
  }

  /// Factory for failure responses (e.g. 400, 502, 503, 504 or network errors)
  factory NavigationRoute.error({
    required String message,
    String? errorCode,
    List<String> warnings = const [],
  }) {
    return NavigationRoute(
      success: false,
      routeAvailable: false,
      message: message,
      errorCode: errorCode,
      warnings: warnings,
    );
  }

  /// Formatted human-readable distance (e.g. "4.8 km" or "650 m")
  String get formattedDistance {
    if (distanceMeters == null) return 'N/A';
    if (distanceMeters! >= 1000) {
      final km = distanceMeters! / 1000;
      return '${km.toStringAsFixed(1)} km';
    }
    return '${distanceMeters!.round()} m';
  }

  /// Formatted human-readable duration (e.g. "12 mins", "1 hr 15 mins", or "< 1 min")
  String get formattedDuration {
    if (durationSeconds == null) return 'N/A';
    final totalSeconds = durationSeconds!.round();
    if (totalSeconds < 60) {
      return '< 1 min';
    }
    final totalMinutes = (totalSeconds / 60).round();
    if (totalMinutes < 60) {
      return '$totalMinutes mins';
    }
    final hours = totalMinutes ~/ 60;
    final minutes = totalMinutes % 60;
    if (minutes == 0) {
      return '$hours hr${hours > 1 ? "s" : ""}';
    }
    return '$hours hr${hours > 1 ? "s" : ""} $minutes min${minutes > 1 ? "s" : ""}';
  }

  bool get hasGeometry => coordinates.length >= 2;
}
