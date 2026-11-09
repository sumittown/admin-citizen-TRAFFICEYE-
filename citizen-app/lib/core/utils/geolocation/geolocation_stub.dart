import 'geolocation_result.dart';

/// Non-web fallback stub for geolocation detection.
Future<GeolocationResult> detectCurrentLocation({
  Duration timeout = const Duration(seconds: 10),
}) async {
  return const GeolocationResult.error(
    'Browser geolocation is only available in web browsers. Please input coordinates manually or use presets.',
  );
}
