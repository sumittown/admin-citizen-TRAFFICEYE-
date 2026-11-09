import '../core/constants/api_endpoints.dart';
import '../core/network/api_client.dart';
import '../core/network/api_exception.dart';
import '../models/category.dart';
import '../models/report.dart';

/// Service managing incident reports and category catalog interactions.
class ReportsService {
  final ApiClient _apiClient;

  ReportsService({ApiClient? apiClient})
    : _apiClient = apiClient ?? ApiClient();

  /// Fetches the catalog of available report categories (public endpoint).
  Future<List<Category>> getCategories() async {
    final response = await _apiClient.get(
      ApiEndpoints.categories,
      attachToken: false,
    );

    if (response is Map<String, dynamic> && response['data'] is List) {
      final list = response['data'] as List;
      return list
          .whereType<Map<String, dynamic>>()
          .map((item) => Category.fromJson(item))
          .toList();
    }

    return const [];
  }

  /// Fetches all city incident reports for the map & dashboard (authenticated).
  Future<List<Report>> getAllReports() async {
    try {
      final response = await _apiClient.get(
        ApiEndpoints.reports,
        attachToken: true,
      );

      if (response is Map<String, dynamic> && response['data'] is List) {
        final list = response['data'] as List;
        return list
            .whereType<Map<String, dynamic>>()
            .map((item) => Report.fromJson(item))
            .toList();
      }
    } catch (_) {
      // Fallback or empty if not accessible
    }

    return const [];
  }

  /// Fetches reports submitted by the authenticated citizen.
  Future<List<Report>> getMyReports() async {
    final response = await _apiClient.get(
      ApiEndpoints.myReports,
      attachToken: true,
    );

    if (response is Map<String, dynamic> && response['data'] is List) {
      final list = response['data'] as List;
      return list
          .whereType<Map<String, dynamic>>()
          .map((item) => Report.fromJson(item))
          .toList();
    }

    return const [];
  }

  /// Fetches details for a single report by its numeric [id].
  Future<Report> getReportById(int id) async {
    final response = await _apiClient.get(
      ApiEndpoints.reportById(id),
      attachToken: true,
    );

    if (response is Map<String, dynamic> &&
        response['data'] is Map<String, dynamic>) {
      final reportData = response['data'] as Map<String, dynamic>;
      return Report.fromJson(reportData);
    }

    throw ApiException.fromResponse(
      statusCode: 404,
      body: {'message': 'Report not found'},
    );
  }

  /// Submits a new incident report to the backend.
  Future<Report> submitReport({
    required int categoryId,
    required String description,
    required double latitude,
    required double longitude,
    String? imageUrl,
  }) async {
    // Safe diagnostic logging: coordinates and category only (no auth tokens)
    // ignore: avoid_print
    print(
      '[ReportsService] Submitting report payload: lat=$latitude, lng=$longitude, categoryId=$categoryId',
    );

    final body = <String, dynamic>{
      'category_id': categoryId,
      'description': description.trim(),
      'latitude': latitude,
      'longitude': longitude,
      'image_url': imageUrl,
    };

    final response = await _apiClient.post(
      ApiEndpoints.reports,
      body: body,
      attachToken: true,
    );

    if (response is Map<String, dynamic> &&
        response['data'] is Map<String, dynamic>) {
      final reportData = response['data'] as Map<String, dynamic>;
      return Report.fromJson(reportData);
    }

    throw const ApiException(
      message: 'Failed to create traffic report. Invalid server response.',
    );
  }

  /// Uploads an incident image for an existing report [reportId].
  /// Returns the updated image URL string served by the backend.
  Future<String> uploadImage(
    int reportId, {
    required List<int> bytes,
    required String filename,
    String? mimeType,
  }) async {
    final response = await _apiClient.postMultipart(
      ApiEndpoints.reportImage(reportId),
      fileField: 'image',
      fileBytes: bytes,
      filename: filename,
      mimeType: mimeType,
      attachToken: true,
    );

    if (response is Map<String, dynamic> &&
        response['data'] is Map<String, dynamic>) {
      final data = response['data'] as Map<String, dynamic>;
      final imageUrl = data['image_url'] as String?;
      if (imageUrl != null) {
        return imageUrl;
      }
    }

    throw const ApiException(
      message: 'Failed to upload image. Invalid server response.',
    );
  }
}
