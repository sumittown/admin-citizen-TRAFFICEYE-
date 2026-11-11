/// TrafficEye Citizen App — Public Road Closure Model
///
/// Encapsulates active municipal road closures returned by GET /api/closures:
/// - Authoritative road name, hazard reason, and severity
/// - PostGIS geometry (LineString, MultiLineString, Polygon, MultiPolygon)
/// - Safety corridor buffer in meters
/// - Real-time active status (excludes cleared closures)
class RoadClosure {
  final int id;
  final int? reportId;
  final String roadName;
  final String reason;
  final String severity;
  final bool isActive;
  final int bufferMeters;
  final DateTime? activatedAt;
  final String geometryType;
  final dynamic coordinates;

  const RoadClosure({
    required this.id,
    this.reportId,
    required this.roadName,
    required this.reason,
    required this.severity,
    required this.isActive,
    required this.bufferMeters,
    this.activatedAt,
    required this.geometryType,
    required this.coordinates,
  });

  factory RoadClosure.fromJson(Map<String, dynamic> json) {
    DateTime? parsedActivatedAt;
    final rawDate = json['activatedAt'] ?? json['activated_at'];
    if (rawDate != null) {
      try {
        parsedActivatedAt = DateTime.parse(rawDate.toString());
      } catch (_) {}
    }

    String geomType = 'LineString';
    dynamic geomCoords = const [];
    final geom = json['geometry'];
    if (geom is Map<String, dynamic>) {
      geomType = geom['type']?.toString() ?? 'LineString';
      geomCoords = geom['coordinates'] ?? const [];
    }

    return RoadClosure(
      id: (json['id'] as num?)?.toInt() ?? 0,
      reportId: (json['reportId'] ?? json['report_id']) as int?,
      roadName: (json['roadName'] ?? json['road_name'])?.toString() ?? 'Closed Road',
      reason: (json['reason'] ?? json['closure_reason'])?.toString() ?? 'Hazard / Road Work',
      severity: (json['severity'])?.toString().toLowerCase() ?? 'major',
      isActive: json['isActive'] == true || json['is_active'] == true,
      bufferMeters: (json['bufferMeters'] ?? json['buffer_meters'] as num?)?.toInt() ?? 30,
      activatedAt: parsedActivatedAt,
      geometryType: geomType,
      coordinates: geomCoords,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'reportId': reportId,
      'roadName': roadName,
      'reason': reason,
      'severity': severity,
      'isActive': isActive,
      'bufferMeters': bufferMeters,
      'activatedAt': activatedAt?.toIso8601String(),
      'geometry': {
        'type': geometryType,
        'coordinates': coordinates,
      },
    };
  }
}

