import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../models/road_closure.dart';

/// Non-web fallback / testing stub for the Navigation Leaflet Map.
Widget buildNavigationPlatformMap({
  required BuildContext context,
  required double? originLat,
  required double? originLng,
  required double? destinationLat,
  required double? destinationLng,
  List<List<double>>? routeCoordinates,
  bool isAlternative = false,
  List<RoadClosure>? closures,
  required String mapElementId,
  void Function(double lat, double lng)? onMapTap,
}) {
  return _NavigationStubMapWidget(
    originLat: originLat,
    originLng: originLng,
    destinationLat: destinationLat,
    destinationLng: destinationLng,
    routeCoordinates: routeCoordinates,
    isAlternative: isAlternative,
    closures: closures,
    onMapTap: onMapTap,
  );
}

void refreshNavigationWebMap({
  required String mapElementId,
  required double? originLat,
  required double? originLng,
  required double? destinationLat,
  required double? destinationLng,
  List<List<double>>? routeCoordinates,
  bool isAlternative = false,
  List<RoadClosure>? closures,
}) {}

class _NavigationStubMapWidget extends StatelessWidget {
  final double? originLat;
  final double? originLng;
  final double? destinationLat;
  final double? destinationLng;
  final List<List<double>>? routeCoordinates;
  final bool isAlternative;
  final List<RoadClosure>? closures;
  final void Function(double lat, double lng)? onMapTap;

  const _NavigationStubMapWidget({
    this.originLat,
    this.originLng,
    this.destinationLat,
    this.destinationLng,
    this.routeCoordinates,
    this.isAlternative = false,
    this.closures,
    this.onMapTap,
  });

  @override
  Widget build(BuildContext context) {
    final hasRoute = routeCoordinates != null && routeCoordinates!.length >= 2;
    final activeClosures = closures?.where((c) => c.isActive).toList() ?? [];

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () {
        // When tapped in tests or stub mode, simulate tapping map coordinate
        onMapTap?.call(28.6129, 77.2295); // India Gate coordinate
      },
      child: Container(
        color: const Color(0xFF0F1722),
        child: Stack(
          children: [
            Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.map_outlined,
                    size: 32,
                    color: AppColors.textMuted,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'TrafficEye Navigation Map Canvas',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.textMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    onMapTap != null ? 'Tap map to place pin' : '',
                    style: const TextStyle(
                      fontSize: 10,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),

            // Route Polyline Layer Indicator (Stub / Test mode)
            if (hasRoute)
              Positioned(
                top: 54,
                left: 16,
                child: Container(
                  key: const Key('route-polyline-display'),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: isAlternative ? const Color(0xFFFB923C) : const Color(0xFF38BDF8),
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.5),
                        blurRadius: 6,
                      ),
                    ],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        isAlternative ? Icons.alt_route_rounded : Icons.route_rounded,
                        size: 14,
                        color: const Color(0xFF0F172A),
                      ),
                      const SizedBox(width: 5),
                      Text(
                        isAlternative
                            ? 'Detour Polyline Active (${routeCoordinates!.length} pts)'
                            : 'Direct Route Polyline (${routeCoordinates!.length} pts)',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF0F172A),
                        ),
                      ),
                    ],
                  ),
                ),
              ),

            // Active Closures Overlay Layer (Stub / Test mode)
            if (activeClosures.isNotEmpty)
              Positioned(
                bottom: 50,
                left: 16,
                child: Container(
                  key: const Key('active-closures-overlay'),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: const Color(0xFF161015),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: const Color(0xFFEF4444).withValues(alpha: 0.6)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        'Active Hazards Overlay: ${activeClosures.length} closures',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFFFCA5A5),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 4,
                        children: activeClosures.map((c) {
                          Color badgeColor = const Color(0xFFEF4444);
                          if (c.severity == 'moderate') {
                            badgeColor = const Color(0xFFEAB308);
                          } else if (c.severity == 'major') {
                            badgeColor = const Color(0xFFF97316);
                          }
                          return Container(
                            key: Key('closure-badge-${c.id}'),
                            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                            decoration: BoxDecoration(
                              color: badgeColor.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(4),
                              border: Border.all(color: badgeColor, width: 0.8),
                            ),
                            child: Text(
                              '${c.roadName} [${c.geometryType}]',
                              style: TextStyle(
                                fontSize: 9.5,
                                color: badgeColor,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ],
                  ),
                ),
              ),

            // Origin Marker Pin
            if (originLat != null && originLng != null)
              Positioned(
                top: 16,
                left: 16,
                child: Container(
                  key: const Key('marker-origin-pin'),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: AppColors.primary,
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.4),
                        blurRadius: 6,
                      ),
                    ],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.my_location_rounded,
                        size: 14,
                        color: AppColors.textInverse,
                      ),
                      const SizedBox(width: 5),
                      Text(
                        'Origin: ${originLat!.toStringAsFixed(4)}, ${originLng!.toStringAsFixed(4)}',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: AppColors.textInverse,
                        ),
                      ),
                    ],
                  ),
                ),
              ),

            // Destination Marker Pin
            if (destinationLat != null && destinationLng != null)
              Positioned(
                bottom: 16,
                right: 16,
                child: Container(
                  key: const Key('marker-dest-pin'),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: const Color(0xFFEF4444),
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.4),
                        blurRadius: 6,
                      ),
                    ],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.flag_rounded,
                        size: 14,
                        color: Colors.white,
                      ),
                      const SizedBox(width: 5),
                      Text(
                        'Destination: ${destinationLat!.toStringAsFixed(4)}, ${destinationLng!.toStringAsFixed(4)}',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
