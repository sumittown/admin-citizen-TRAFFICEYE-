import 'status_history.dart';

/// Traffic incident report submitted by a citizen.
class Report {
  final int id;
  final int userId;
  final int categoryId;
  final String? categoryName;
  final String description;
  final String? imageUrl;
  final double latitude;
  final double longitude;
  final String status;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final List<StatusHistory> statusHistory;

  const Report({
    required this.id,
    required this.userId,
    required this.categoryId,
    this.categoryName,
    required this.description,
    this.imageUrl,
    required this.latitude,
    required this.longitude,
    required this.status,
    this.createdAt,
    this.updatedAt,
    this.statusHistory = const [],
  });

  factory Report.fromJson(Map<String, dynamic> json) {
    // Parse coordinates safely across num and string representations
    double parseCoordinate(dynamic val) {
      if (val is num) return val.toDouble();
      if (val is String) return double.tryParse(val) ?? 0.0;
      return 0.0;
    }

    List<StatusHistory> parseHistory(dynamic historyData) {
      if (historyData is List) {
        return historyData
            .whereType<Map<String, dynamic>>()
            .map((item) => StatusHistory.fromJson(item))
            .toList();
      }
      return const [];
    }

    return Report(
      id: json['id'] is int
          ? json['id'] as int
          : int.parse(json['id'].toString()),
      userId: json['user_id'] is int
          ? json['user_id'] as int
          : int.parse(json['user_id'].toString()),
      categoryId: json['category_id'] is int
          ? json['category_id'] as int
          : int.parse(json['category_id'].toString()),
      categoryName: json['category_name'] as String?,
      description: json['description'] as String? ?? '',
      imageUrl: json['image_url'] as String?,
      latitude: parseCoordinate(json['latitude']),
      longitude: parseCoordinate(json['longitude']),
      status: json['status'] as String? ?? 'pending',
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'].toString())
          : null,
      updatedAt: json['updated_at'] != null
          ? DateTime.tryParse(json['updated_at'].toString())
          : null,
      statusHistory: parseHistory(json['status_history']),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'user_id': userId,
      'category_id': categoryId,
      'category_name': categoryName,
      'description': description,
      'image_url': imageUrl,
      'latitude': latitude,
      'longitude': longitude,
      'status': status,
      'created_at': createdAt?.toIso8601String(),
      'updated_at': updatedAt?.toIso8601String(),
      if (statusHistory.isNotEmpty)
        'status_history': statusHistory.map((h) => h.toJson()).toList(),
    };
  }

  Report copyWith({
    int? id,
    int? userId,
    int? categoryId,
    String? categoryName,
    String? description,
    String? imageUrl,
    double? latitude,
    double? longitude,
    String? status,
    DateTime? createdAt,
    DateTime? updatedAt,
    List<StatusHistory>? statusHistory,
  }) {
    return Report(
      id: id ?? this.id,
      userId: userId ?? this.userId,
      categoryId: categoryId ?? this.categoryId,
      categoryName: categoryName ?? this.categoryName,
      description: description ?? this.description,
      imageUrl: imageUrl ?? this.imageUrl,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      status: status ?? this.status,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      statusHistory: statusHistory ?? this.statusHistory,
    );
  }

  @override
  String toString() =>
      'Report(id: $id, category: $categoryName, status: $status)';
}
