import '../core/constants/api_endpoints.dart';
import '../core/network/api_client.dart';
import '../core/network/api_exception.dart';
import '../core/storage/session_storage.dart';
import '../models/user.dart';

/// Service managing citizen authentication: registration, login, profile, and logout.
class AuthService {
  final ApiClient _apiClient;

  AuthService({ApiClient? apiClient}) : _apiClient = apiClient ?? ApiClient();

  /// Registers a new citizen user, persists session token, and returns the created [User].
  Future<User> register({
    required String name,
    required String email,
    required String password,
    String? phone,
  }) async {
    final body = <String, dynamic>{
      'name': name.trim(),
      'email': email.trim().toLowerCase(),
      'password': password,
      if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
    };

    final response = await _apiClient.post(
      ApiEndpoints.register,
      body: body,
      attachToken: false,
    );

    if (response is Map<String, dynamic> &&
        response['data'] is Map<String, dynamic>) {
      final data = response['data'] as Map<String, dynamic>;
      final token = data['token'] as String?;

      if (data.containsKey('user') && data['user'] is Map<String, dynamic>) {
        final userData = data['user'] as Map<String, dynamic>;
        if (token != null) {
          await SessionStorage.saveToken(token);
        }
        await SessionStorage.saveUser(userData);
        return User.fromJson(userData);
      } else if (data.containsKey('id')) {
        // Direct user payload from POST /api/auth/register
        if (token != null) {
          await SessionStorage.saveToken(token);
        }
        return User.fromJson(data);
      }
    }

    throw const ApiException(
      message: 'Unexpected server response format during registration.',
    );
  }

  /// Authenticates an existing citizen with [email] and [password],
  /// persists the session token and user profile, and returns the [User].
  Future<User> login({required String email, required String password}) async {
    final body = {'email': email.trim().toLowerCase(), 'password': password};

    final response = await _apiClient.post(
      ApiEndpoints.login,
      body: body,
      attachToken: false,
    );

    if (response is Map<String, dynamic> &&
        response['data'] is Map<String, dynamic>) {
      final data = response['data'] as Map<String, dynamic>;
      final token = data['token'] as String?;
      final userData = data['user'] as Map<String, dynamic>?;

      if (token != null) {
        await SessionStorage.saveToken(token);
      }
      if (userData != null) {
        await SessionStorage.saveUser(userData);
        return User.fromJson(userData);
      }
    }

    throw const ApiException(
      message: 'Unexpected server response format during login.',
    );
  }

  /// Fetches the currently authenticated citizen's profile from the backend.
  Future<User> getMe() async {
    final response = await _apiClient.get(ApiEndpoints.me, attachToken: true);

    if (response is Map<String, dynamic> &&
        response['data'] is Map<String, dynamic>) {
      final userData = response['data'] as Map<String, dynamic>;
      await SessionStorage.saveUser(userData);
      return User.fromJson(userData);
    }

    throw const ApiException(
      message: 'Failed to retrieve authenticated user profile.',
    );
  }

  /// Retrieves the cached user profile from local storage if available.
  Future<User?> getCachedUser() async {
    final userData = await SessionStorage.getUser();
    if (userData != null) {
      return User.fromJson(userData);
    }
    return null;
  }

  /// Checks if the citizen currently has a saved session token.
  Future<bool> isLoggedIn() async {
    return await SessionStorage.isLoggedIn();
  }

  /// Clears stored credentials and session data.
  Future<void> logout() async {
    await SessionStorage.clearAll();
  }
}
