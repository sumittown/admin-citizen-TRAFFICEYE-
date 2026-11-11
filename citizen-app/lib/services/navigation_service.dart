import '../core/constants/api_endpoints.dart';
import '../core/network/api_client.dart';
import '../core/network/api_exception.dart';
import '../models/navigation_route.dart';
import '../models/road_closure.dart';

/// TrafficEye Citizen App — Navigation Service
///
/// Communicates with backend navigation endpoints:
///   GET /api/routes/directions
///
/// Implements strict error handling:
/// - Validates coordinate constraints before request
/// - Handles 400 Bad Request (missing or out of bounds coordinates)
/// - Handles 502 Bad Gateway (provider malformed/invalid geometry)
/// - Handles 503 Service Unavailable (routing provider down)
/// - Handles 504 Gateway Timeout (provider timeout)
/// - Transparently handles routeAvailable: false (all candidates blocked)
/// - Never fabricates fake routes, distance or travel time
class NavigationService {
  final ApiClient _apiClient;

  NavigationService({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient();

  /// Requests incident-aware driving directions between origin and destination.
  Future<NavigationRoute> getDirections({
    required double originLat,
    required double originLng,
    required double destinationLat,
    required double destinationLng,
  }) async {
    // 1. Client-side sanity checks
    if (originLat < -90 || originLat > 90 || destinationLat < -90 || destinationLat > 90) {
      return NavigationRoute.error(
        message: 'Latitude must be between -90 and 90 degrees.',
        errorCode: 'OUT_OF_BOUNDS_LATITUDE',
      );
    }

    if (originLng < -180 || originLng > 180 || destinationLng < -180 || destinationLng > 180) {
      return NavigationRoute.error(
        message: 'Longitude must be between -180 and 180 degrees.',
        errorCode: 'OUT_OF_BOUNDS_LONGITUDE',
      );
    }

    if (originLat == destinationLat && originLng == destinationLng) {
      return NavigationRoute.error(
        message: 'Origin and destination coordinates must be different.',
        errorCode: 'IDENTICAL_COORDINATES',
      );
    }

    try {
      final queryParams = {
        'originLat': originLat,
        'originLng': originLng,
        'destinationLat': destinationLat,
        'destinationLng': destinationLng,
      };

      final response = await _apiClient.get(
        ApiEndpoints.directions,
        queryParameters: queryParams,
        attachToken: false, // Directions can be requested by citizens with or without JWT
      );

      if (response is Map<String, dynamic>) {
        return NavigationRoute.fromJson(response);
      }

      return NavigationRoute.error(
        message: 'Invalid response format received from routing server.',
        errorCode: 'MALFORMED_RESPONSE',
      );
    } on ApiException catch (e) {
      // Check if backend returned structured error body with warnings or routeAvailable flag
      if (e.details is Map<String, dynamic>) {
        final detailsMap = e.details as Map<String, dynamic>;
        return NavigationRoute.fromJson(detailsMap);
      }

      String message;
      String? errorCode;

      switch (e.statusCode) {
        case 400:
          message = e.message.isNotEmpty ? e.message : 'Invalid origin or destination coordinates.';
          errorCode = 'VALIDATION_ERROR';
          break;
        case 502:
          message = 'Routing service encountered an invalid provider response. Please try again.';
          errorCode = 'ROUTING_PROVIDER_ERROR';
          break;
        case 503:
          message = 'Routing engine service is temporarily unavailable. Please try again in a few moments.';
          errorCode = 'ROUTING_PROVIDER_UNAVAILABLE';
          break;
        case 504:
          message = 'Routing calculation timed out. Please check connection and try again.';
          errorCode = 'ROUTING_PROVIDER_TIMEOUT';
          break;
        default:
          message = e.message.isNotEmpty ? e.message : 'Unable to calculate navigation route.';
          errorCode = 'NETWORK_ERROR';
      }

      return NavigationRoute.error(
        message: message,
        errorCode: errorCode,
      );
    } catch (e) {
      return NavigationRoute.error(
        message: 'An unexpected error occurred while planning your route: $e',
        errorCode: 'UNEXPECTED_ERROR',
      );
    }
  }

  /// Fetches public active road closures from GET /api/closures.
  /// Handles failures gracefully by returning an empty list so map and
  /// navigation never crash when the closure feed is temporarily unavailable.
  Future<List<RoadClosure>> getActiveClosures() async {
    try {
      final response = await _apiClient.get(
        ApiEndpoints.closures,
        attachToken: false,
      );

      if (response is Map<String, dynamic> && response['data'] is List) {
        final list = response['data'] as List;
        return list
            .map((item) => RoadClosure.fromJson(item as Map<String, dynamic>))
            .where((c) => c.isActive)
            .toList();
      }
      return const [];
    } catch (_) {
      // Graceful fallback when closures API is unreachable or fails
      return const [];
    }
  }
}
