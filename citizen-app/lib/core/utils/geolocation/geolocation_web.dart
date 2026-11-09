// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:html' as html;

import 'geolocation_result.dart';

/// Web implementation of browser geolocation detection.
/// Uses [maximumAge: Duration.zero] to prevent returning stale cached coordinates.
Future<GeolocationResult> detectCurrentLocation({
  Duration timeout = const Duration(seconds: 10),
}) async {
  try {
    final geolocation = html.window.navigator.geolocation;

    // Request high accuracy with zero maximumAge to bypass stale browser cache
    final pos = await geolocation.getCurrentPosition(
      enableHighAccuracy: true,
      timeout: timeout,
      maximumAge: Duration.zero,
    );
    final coords = pos.coords;
    if (coords != null && coords.latitude != null && coords.longitude != null) {
      final lat = coords.latitude!.toDouble();
      final lng = coords.longitude!.toDouble();
      final acc = coords.accuracy?.toDouble();
      // Diagnostic logging without sensitive user tokens
      // ignore: avoid_print
      print(
        '[Geolocation] Fresh coordinates detected: lat=$lat, lng=$lng, accuracy=${acc != null ? "${acc.toStringAsFixed(1)}m" : "unknown"}',
      );
      return GeolocationResult.success(
        latitude: lat,
        longitude: lng,
        accuracy: acc,
      );
    }
    return const GeolocationResult.error(
      'Location coordinates could not be retrieved. Please enter coordinates manually.',
    );
  } catch (err) {
    if (err is html.PositionError) {
      if (err.code == html.PositionError.TIMEOUT) {
        // High accuracy timed out. Fallback to standard network location with zero maximumAge.
        try {
          // ignore: avoid_print
          print(
            '[Geolocation] High accuracy timed out, attempting standard accuracy fallback...',
          );
          final fallbackPos = await html.window.navigator.geolocation
              .getCurrentPosition(
                enableHighAccuracy: false,
                timeout: const Duration(seconds: 6),
                maximumAge: Duration.zero,
              );
          final fallbackCoords = fallbackPos.coords;
          if (fallbackCoords != null &&
              fallbackCoords.latitude != null &&
              fallbackCoords.longitude != null) {
            final lat = fallbackCoords.latitude!.toDouble();
            final lng = fallbackCoords.longitude!.toDouble();
            final acc = fallbackCoords.accuracy?.toDouble();
            // ignore: avoid_print
            print(
              '[Geolocation] Fallback coordinates detected: lat=$lat, lng=$lng, accuracy=${acc != null ? "${acc.toStringAsFixed(1)}m" : "unknown"}',
            );
            return GeolocationResult.success(
              latitude: lat,
              longitude: lng,
              accuracy: acc,
            );
          }
        } catch (_) {
          // Fallback also failed; proceed to normal timeout error handling below.
        }
      }

      switch (err.code) {
        case html.PositionError.PERMISSION_DENIED:
          return const GeolocationResult.error(
            'Location permission was denied. Please allow location access in your browser or enter coordinates manually.',
          );
        case html.PositionError.POSITION_UNAVAILABLE:
          return const GeolocationResult.error(
            'Location information is currently unavailable. Please check your device location settings or enter coordinates manually.',
          );
        case html.PositionError.TIMEOUT:
          return const GeolocationResult.error(
            'Location request timed out. Please try again or enter coordinates manually.',
          );
        default:
          return GeolocationResult.error(
            'Location error: ${err.message ?? "Unknown position error"}. Please enter coordinates manually.',
          );
      }
    }
    return GeolocationResult.error(
      'Unable to detect location ($err). Please enter coordinates manually.',
    );
  }
}
