import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// Manages local persistence for citizen authentication sessions.
/// Stores JWT tokens and cached user profiles securely in SharedPreferences.
class SessionStorage {
  static const String _tokenKey = 'trafficeye_jwt_token';
  static const String _userKey = 'trafficeye_current_user';

  // Cached instance for fast access
  static SharedPreferences? _prefs;

  static Future<SharedPreferences> _getPrefs() async {
    _prefs ??= await SharedPreferences.getInstance();
    return _prefs!;
  }

  /// Persists the citizen's JWT authorization token.
  static Future<void> saveToken(String token) async {
    final prefs = await _getPrefs();
    await prefs.setString(_tokenKey, token);
  }

  /// Retrieves the saved JWT token, or null if unauthenticated.
  static Future<String?> getToken() async {
    final prefs = await _getPrefs();
    return prefs.getString(_tokenKey);
  }

  /// Removes the stored JWT token.
  static Future<void> clearToken() async {
    final prefs = await _getPrefs();
    await prefs.remove(_tokenKey);
  }

  /// Checks if a valid non-empty token is currently present.
  static Future<bool> isLoggedIn() async {
    final token = await getToken();
    return token != null && token.isNotEmpty;
  }

  /// Persists a copy of the user's basic profile JSON.
  static Future<void> saveUser(Map<String, dynamic> userMap) async {
    final prefs = await _getPrefs();
    await prefs.setString(_userKey, jsonEncode(userMap));
  }

  /// Retrieves the cached user profile JSON, or null if none saved.
  static Future<Map<String, dynamic>?> getUser() async {
    final prefs = await _getPrefs();
    final userString = prefs.getString(_userKey);
    if (userString == null || userString.isEmpty) return null;
    try {
      final decoded = jsonDecode(userString);
      if (decoded is Map<String, dynamic>) {
        return decoded;
      }
    } catch (_) {
      // Corrupt data fallback
      await prefs.remove(_userKey);
    }
    return null;
  }

  /// Removes the cached user profile.
  static Future<void> clearUser() async {
    final prefs = await _getPrefs();
    await prefs.remove(_userKey);
  }

  /// Clears all authentication session data (tokens and user info).
  static Future<void> clearAll() async {
    final prefs = await _getPrefs();
    await prefs.remove(_tokenKey);
    await prefs.remove(_userKey);
  }
}
