import 'package:flutter/material.dart';

import '../../models/user.dart';
import '../../routes/app_routes.dart';
import '../../services/auth_service.dart';
import '../constants/app_colors.dart';
import '../network/api_client.dart';
import '../network/api_exception.dart';
import '../storage/session_storage.dart';

/// State management controller for citizen authentication.
/// Handles reactive session persistence, JWT lifecycle, and auth state notifications.
class AuthNotifier extends ChangeNotifier {
  final AuthService _authService;

  User? _currentUser;
  bool _isLoading = false;
  bool _isInitialized = false;
  String? _errorMessage;

  bool _isHandlingSessionExpiration = false;
  DateTime? _lastSessionExpirationHandledAt;

  AuthNotifier({AuthService? authService, bool registerGlobalHandler = true})
    : _authService = authService ?? AuthService() {
    if (registerGlobalHandler) {
      ApiClient.defaultOnSessionExpired = handleSessionExpired;
    }
  }

  @override
  void dispose() {
    if (ApiClient.defaultOnSessionExpired == handleSessionExpired) {
      ApiClient.defaultOnSessionExpired = null;
    }
    super.dispose();
  }

  // --- Getters ---
  User? get currentUser => _currentUser;
  bool get isAuthenticated => _currentUser != null;
  bool get isLoading => _isLoading;
  bool get isInitialized => _isInitialized;
  String? get errorMessage => _errorMessage;

  /// Clears any active error message.
  void clearError() {
    if (_errorMessage != null) {
      _errorMessage = null;
      notifyListeners();
    }
  }

  /// Centralized handler for invalid or expired citizen sessions (HTTP 401).
  /// Deduplicates simultaneous 401 responses, clears session storage,
  /// updates auth state, and navigates to the login screen with a notification.
  Future<void> handleSessionExpired({
    String message = 'Your session has expired. Please sign in again.',
  }) async {
    final now = DateTime.now();
    // Guard against duplicate invocations when multiple requests fail with 401 simultaneously
    if (_isHandlingSessionExpiration) return;
    if (_lastSessionExpirationHandledAt != null &&
        now.difference(_lastSessionExpirationHandledAt!) <
            const Duration(seconds: 2)) {
      return;
    }

    _isHandlingSessionExpiration = true;
    _lastSessionExpirationHandledAt = now;

    try {
      // 1. Wipe local session storage
      await SessionStorage.clearAll();

      // 2. Update auth state
      _currentUser = null;
      _errorMessage = message;
      notifyListeners();

      // 3. Display session expiration notification
      final messenger = AppRoutes.scaffoldMessengerKey.currentState;
      if (messenger != null) {
        messenger.hideCurrentSnackBar();
        messenger.showSnackBar(
          SnackBar(
            content: Text(message),
            backgroundColor: AppColors.error,
            behavior: SnackBarBehavior.floating,
            duration: const Duration(seconds: 4),
          ),
        );
      }

      // 4. Navigate to login using existing routing architecture if not already on login
      final nav = AppRoutes.navigatorKey.currentState;
      if (nav != null &&
          AppRoutes.currentRoute != AppRoutes.login &&
          AppRoutes.currentRoute != AppRoutes.initial) {
        nav.pushNamedAndRemoveUntil(AppRoutes.login, (route) => false);
      }
    } finally {
      _isHandlingSessionExpiration = false;
    }
  }

  /// Initializes session on app startup: verifies stored JWT token against `/api/auth/me`.
  Future<void> initialize() async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final token = await SessionStorage.getToken();
      if (token != null && token.isNotEmpty) {
        // Fast optimistic recovery from cached profile
        final cached = await _authService.getCachedUser();
        if (cached != null) {
          _currentUser = cached;
          notifyListeners();
        }

        // Live verification against backend /api/auth/me
        try {
          final liveUser = await _authService.getMe();
          _currentUser = liveUser;
        } on ApiException catch (e) {
          // If token is expired or invalid (401/403), wipe local session
          if (e.isUnauthorized || e.isForbidden) {
            await handleSessionExpired();
          }
          // If offline or network issue, retain cached user profile
        } catch (_) {
          // Keep cached profile if temporary network hiccup
        }
      } else {
        _currentUser = null;
      }
    } finally {
      _isLoading = false;
      _isInitialized = true;
      notifyListeners();
    }
  }

  /// Logs in with [email] and [password]. Returns true if successful.
  Future<bool> login({required String email, required String password}) async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final user = await _authService.login(email: email, password: password);
      _currentUser = user;
      _errorMessage = null;
      return true;
    } on ApiException catch (e) {
      _errorMessage = e.message;
      return false;
    } catch (e) {
      _errorMessage =
          'An unexpected error occurred during login. Please try again.';
      return false;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  /// Registers a new citizen user.
  /// If [autoLogin] is true, immediately logs in upon successful registration to acquire JWT.
  Future<bool> register({
    required String name,
    required String email,
    required String password,
    String? phone,
    bool autoLogin = true,
  }) async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final registeredUser = await _authService.register(
        name: name,
        email: email,
        password: password,
        phone: phone,
      );

      if (autoLogin) {
        final loggedInUser = await _authService.login(
          email: email,
          password: password,
        );
        _currentUser = loggedInUser;
      } else {
        _currentUser = registeredUser;
      }

      _errorMessage = null;
      return true;
    } on ApiException catch (e) {
      _errorMessage = e.message;
      return false;
    } catch (e) {
      _errorMessage =
          'Registration failed. Please check your information and try again.';
      return false;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  /// Fetches the freshest citizen profile from `/api/auth/me`.
  Future<void> refreshProfile() async {
    try {
      final user = await _authService.getMe();
      _currentUser = user;
      notifyListeners();
    } on ApiException catch (e) {
      if (e.isUnauthorized || e.isForbidden) {
        await handleSessionExpired();
      }
    } catch (_) {}
  }

  /// Clears stored credentials and resets authentication state.
  Future<void> logout() async {
    _isLoading = true;
    notifyListeners();

    try {
      await _authService.logout();
    } finally {
      _currentUser = null;
      _errorMessage = null;
      _isLoading = false;
      notifyListeners();
    }
  }
}
