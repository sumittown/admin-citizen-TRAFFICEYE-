import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import '../storage/session_storage.dart';
import 'api_exception.dart';

/// HTTP Client abstraction for TrafficEye backend communication.
/// Handles headers, authentication tokens, JSON encoding/decoding,
/// multipart image uploads, timeouts, and consistent error transformation.
class ApiClient {
  final http.Client _httpClient;
  final Duration timeout;

  /// Optional instance-specific callback invoked when an authenticated request returns HTTP 401.
  final FutureOr<void> Function()? onSessionExpired;

  /// Default application-wide session expiration handler.
  static FutureOr<void> Function()? defaultOnSessionExpired;

  ApiClient({
    http.Client? httpClient,
    this.timeout = const Duration(seconds: 20),
    this.onSessionExpired,
  }) : _httpClient = httpClient ?? http.Client();

  /// Default headers sent with JSON requests.
  Map<String, String> _buildHeaders({
    String? token,
    Map<String, String>? extraHeaders,
  }) {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }

    if (extraHeaders != null) {
      headers.addAll(extraHeaders);
    }

    return headers;
  }

  /// Resolves the authorization token: uses provided [token] or falls back
  /// to token stored in [SessionStorage].
  Future<String?> _resolveToken(
    String? token, {
    bool attachToken = true,
  }) async {
    if (!attachToken) return null;
    if (token != null && token.isNotEmpty) return token;
    return await SessionStorage.getToken();
  }

  /// Sends a GET request to [url].
  Future<dynamic> get(
    String url, {
    Map<String, String>? headers,
    Map<String, dynamic>? queryParameters,
    String? token,
    bool attachToken = true,
  }) async {
    try {
      final resolvedToken = await _resolveToken(
        token,
        attachToken: attachToken,
      );
      final isAuthRequest = attachToken || (token != null && token.isNotEmpty);
      Uri uri = Uri.parse(url);
      if (queryParameters != null && queryParameters.isNotEmpty) {
        final currentQuery = Map<String, dynamic>.from(uri.queryParameters);
        queryParameters.forEach((key, value) {
          if (value != null) {
            currentQuery[key] = value.toString();
          }
        });
        uri = uri.replace(queryParameters: currentQuery);
      }

      final response = await _httpClient
          .get(
            uri,
            headers: _buildHeaders(token: resolvedToken, extraHeaders: headers),
          )
          .timeout(timeout);

      return _handleResponse(response, isAuthenticatedRequest: isAuthRequest);
    } catch (e) {
      _handleError(e);
    }
  }

  /// Sends a POST request to [url] with a JSON [body].
  Future<dynamic> post(
    String url, {
    dynamic body,
    Map<String, String>? headers,
    String? token,
    bool attachToken = true,
  }) async {
    try {
      final resolvedToken = await _resolveToken(
        token,
        attachToken: attachToken,
      );
      final isAuthRequest = attachToken || (token != null && token.isNotEmpty);
      final uri = Uri.parse(url);

      final response = await _httpClient
          .post(
            uri,
            headers: _buildHeaders(token: resolvedToken, extraHeaders: headers),
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(timeout);

      return _handleResponse(response, isAuthenticatedRequest: isAuthRequest);
    } catch (e) {
      _handleError(e);
    }
  }

  /// Sends a PATCH request to [url] with a JSON [body].
  Future<dynamic> patch(
    String url, {
    dynamic body,
    Map<String, String>? headers,
    String? token,
    bool attachToken = true,
  }) async {
    try {
      final resolvedToken = await _resolveToken(
        token,
        attachToken: attachToken,
      );
      final isAuthRequest = attachToken || (token != null && token.isNotEmpty);
      final uri = Uri.parse(url);

      final response = await _httpClient
          .patch(
            uri,
            headers: _buildHeaders(token: resolvedToken, extraHeaders: headers),
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(timeout);

      return _handleResponse(response, isAuthenticatedRequest: isAuthRequest);
    } catch (e) {
      _handleError(e);
    }
  }

  /// Sends a DELETE request to [url].
  Future<dynamic> delete(
    String url, {
    Map<String, String>? headers,
    String? token,
    bool attachToken = true,
  }) async {
    try {
      final resolvedToken = await _resolveToken(
        token,
        attachToken: attachToken,
      );
      final isAuthRequest = attachToken || (token != null && token.isNotEmpty);
      final uri = Uri.parse(url);

      final response = await _httpClient
          .delete(
            uri,
            headers: _buildHeaders(token: resolvedToken, extraHeaders: headers),
          )
          .timeout(timeout);

      return _handleResponse(response, isAuthenticatedRequest: isAuthRequest);
    } catch (e) {
      _handleError(e);
    }
  }

  /// Sends a multipart/form-data POST request to [url] with raw byte data.
  Future<dynamic> postMultipart(
    String url, {
    required String fileField,
    required List<int> fileBytes,
    required String filename,
    String? mimeType,
    Map<String, String>? fields,
    String? token,
    bool attachToken = true,
  }) async {
    try {
      final resolvedToken = await _resolveToken(
        token,
        attachToken: attachToken,
      );
      final isAuthRequest = attachToken || (token != null && token.isNotEmpty);
      final uri = Uri.parse(url);

      final request = http.MultipartRequest('POST', uri);
      if (resolvedToken != null && resolvedToken.isNotEmpty) {
        request.headers['Authorization'] = 'Bearer $resolvedToken';
      }

      if (fields != null) {
        request.fields.addAll(fields);
      }

      final mediaType = resolveMediaType(filename, mimeType);

      request.files.add(
        http.MultipartFile.fromBytes(
          fileField,
          fileBytes,
          filename: filename,
          contentType: mediaType,
        ),
      );

      final streamedResponse = await _httpClient.send(request).timeout(timeout);
      final response = await http.Response.fromStream(streamedResponse);

      return _handleResponse(response, isAuthenticatedRequest: isAuthRequest);
    } catch (e) {
      _handleError(e);
    }
  }

  /// Determines the appropriate [MediaType] for an uploaded file based on
  /// provided [mimeType] or file extension fallback.
  static MediaType resolveMediaType(String filename, [String? mimeType]) {
    if (mimeType != null && mimeType.isNotEmpty) {
      final normalized = mimeType.trim().toLowerCase();
      if (normalized == 'image/jpeg' || normalized == 'image/jpg') {
        return MediaType('image', 'jpeg');
      } else if (normalized == 'image/png') {
        return MediaType('image', 'png');
      } else if (normalized == 'image/webp') {
        return MediaType('image', 'webp');
      }
      try {
        return MediaType.parse(mimeType);
      } catch (_) {}
    }

    final lower = filename.toLowerCase();
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
      return MediaType('image', 'jpeg');
    } else if (lower.endsWith('.png')) {
      return MediaType('image', 'png');
    } else if (lower.endsWith('.webp')) {
      return MediaType('image', 'webp');
    }

    return MediaType('application', 'octet-stream');
  }

  /// Handles and parses the HTTP response, throwing [ApiException] on non-2xx status.
  /// If an authenticated request receives HTTP 401, invokes the centralized session expiration handler.
  dynamic _handleResponse(
    http.Response response, {
    bool isAuthenticatedRequest = false,
  }) {
    dynamic parsedBody;
    if (response.body.isNotEmpty) {
      try {
        parsedBody = jsonDecode(response.body);
      } catch (_) {
        parsedBody = response.body;
      }
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return parsedBody;
    }

    if (response.statusCode == 401 && isAuthenticatedRequest) {
      _notifySessionExpired();
    }

    throw ApiException.fromResponse(
      statusCode: response.statusCode,
      body: parsedBody,
    );
  }

  /// Triggers the session expiration callback if registered.
  void _notifySessionExpired() {
    final handler = onSessionExpired ?? defaultOnSessionExpired;
    if (handler != null) {
      try {
        final result = handler();
        if (result is Future) {
          result.catchError((_) {});
        }
      } catch (_) {}
    }
  }

  /// Translates low-level exceptions into [ApiException].
  Never _handleError(dynamic error) {
    if (error is ApiException) {
      throw error;
    } else if (error is TimeoutException) {
      throw ApiException.network(
        message: 'Connection timed out. Please try again.',
        details: error,
      );
    } else if (error is http.ClientException) {
      throw ApiException.network(
        message: 'Could not connect to the TrafficEye server. Please verify the server is running.',
        details: error.message,
      );
    } else if (error is FormatException) {
      throw ApiException(
        message: 'Invalid response format received from server.',
        details: error.message,
      );
    } else {
      throw ApiException.network(
        message: error?.toString() ?? 'An unexpected network error occurred.',
        details: error,
      );
    }
  }
}
