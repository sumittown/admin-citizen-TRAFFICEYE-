/// Custom exception class representing network, HTTP, and API errors in TrafficEye.
class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final dynamic details;

  const ApiException({required this.message, this.statusCode, this.details});

  /// Factory for client/connection-level errors (e.g. SocketException, TimeoutException).
  factory ApiException.network({
    String message = 'Unable to connect to TrafficEye server. Please check your internet connection.',
    dynamic details,
  }) {
    return ApiException(message: message, statusCode: null, details: details);
  }

  /// Factory for HTTP-level responses with non-2xx status codes.
  factory ApiException.http({
    required int statusCode,
    String? message,
    dynamic details,
  }) {
    final defaultMessage = _defaultMessageForStatus(statusCode);
    return ApiException(
      message: message ?? defaultMessage,
      statusCode: statusCode,
      details: details,
    );
  }

  /// Factory when the backend returned an explicit `{ "status": "error", "message": "..." }`.
  factory ApiException.fromResponse({
    required int statusCode,
    required dynamic body,
  }) {
    String? extractedMessage;
    dynamic extractedDetails;

    if (body is Map<String, dynamic>) {
      if (body['message'] is String) {
        extractedMessage = body['message'] as String;
      } else if (body['errors'] is List) {
        final errorsList = body['errors'] as List;
        extractedMessage = errorsList.map((e) => e.toString()).join('\n');
      } else if (body['error'] is String) {
        extractedMessage = body['error'] as String;
      }
      extractedDetails = body['errors'] ?? body['details'];
    }

    return ApiException(
      message: extractedMessage ?? _defaultMessageForStatus(statusCode),
      statusCode: statusCode,
      details: extractedDetails,
    );
  }

  static String _defaultMessageForStatus(int statusCode) {
    switch (statusCode) {
      case 400:
        return 'Invalid request data.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'Access forbidden.';
      case 404:
        return 'Requested resource was not found.';
      case 409:
        return 'A conflict occurred with existing data.';
      case 413:
        return 'Uploaded file exceeds the maximum allowed size (5MB).';
      case 500:
        return 'Internal server error. Please try again later.';
      default:
        return 'An error occurred (HTTP $statusCode).';
    }
  }

  bool get isUnauthorized => statusCode == 401;
  bool get isForbidden => statusCode == 403;
  bool get isNotFound => statusCode == 404;

  @override
  String toString() {
    if (statusCode != null) {
      return 'ApiException [$statusCode]: $message';
    }
    return 'ApiException: $message';
  }
}
