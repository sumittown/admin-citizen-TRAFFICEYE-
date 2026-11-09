/// Outcome of a device or browser geolocation acquisition attempt.
class GeolocationResult {
  final double? latitude;
  final double? longitude;
  final double? accuracy;
  final String? errorMessage;
  final bool isSuccess;

  const GeolocationResult.success({
    required double this.latitude,
    required double this.longitude,
    this.accuracy,
  }) : errorMessage = null,
       isSuccess = true;

  const GeolocationResult.error(String this.errorMessage)
    : latitude = null,
      longitude = null,
      accuracy = null,
      isSuccess = false;

  @override
  String toString() {
    if (isSuccess) {
      return 'GeolocationResult.success($latitude, $longitude, accuracy: ${accuracy}m)';
    }
    return 'GeolocationResult.error($errorMessage)';
  }
}
