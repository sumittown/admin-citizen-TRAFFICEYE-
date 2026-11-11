import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../models/road_closure.dart';
import 'navigation_map_platform.dart';

/// Interactive Map display for Citizen Navigation (Phase 6).
/// Features:
/// - Full driving route polyline rendering (Direct Cyan vs Detour Orange)
/// - Authoritative active road closures visualization (LineString, Polygon, Multi geometries)
/// - Origin (neon lime) and destination (coral red) pin tracking
/// - Responsive auto-fit bounds framing the calculated route corridor
/// - Tap-to-set origin & destination capability
class NavigationMapWidget extends StatefulWidget {
  final double? originLat;
  final double? originLng;
  final double? destinationLat;
  final double? destinationLng;
  final List<List<double>>? routeCoordinates;
  final bool isAlternative;
  final List<RoadClosure>? closures;
  final void Function(double lat, double lng)? onMapTap;

  const NavigationMapWidget({
    super.key,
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
  State<NavigationMapWidget> createState() => _NavigationMapWidgetState();
}

class _NavigationMapWidgetState extends State<NavigationMapWidget> {
  final String _mapElementId = 'trafficeye-navigation-leaflet-map';

  @override
  void didUpdateWidget(NavigationMapWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.originLat != widget.originLat ||
        oldWidget.originLng != widget.originLng ||
        oldWidget.destinationLat != widget.destinationLat ||
        oldWidget.destinationLng != widget.destinationLng ||
        oldWidget.routeCoordinates != widget.routeCoordinates ||
        oldWidget.isAlternative != widget.isAlternative ||
        oldWidget.closures != widget.closures) {
      refreshNavigationWebMap(
        mapElementId: _mapElementId,
        originLat: widget.originLat,
        originLng: widget.originLng,
        destinationLat: widget.destinationLat,
        destinationLng: widget.destinationLng,
        routeCoordinates: widget.routeCoordinates,
        isAlternative: widget.isAlternative,
        closures: widget.closures,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final hasOrigin = widget.originLat != null && widget.originLng != null;
    final hasDest = widget.destinationLat != null && widget.destinationLng != null;
    final hasRoute = widget.routeCoordinates != null && widget.routeCoordinates!.length >= 2;
    final closuresCount = widget.closures?.where((c) => c.isActive).length ?? 0;

    return Container(
      height: 380,
      decoration: BoxDecoration(
        color: const Color(0xFF0C131A),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.4),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          // 1. Leaflet Map View (Web / Stub fallback)
          Positioned.fill(
            child: buildNavigationPlatformMap(
              context: context,
              originLat: widget.originLat,
              originLng: widget.originLng,
              destinationLat: widget.destinationLat,
              destinationLng: widget.destinationLng,
              routeCoordinates: widget.routeCoordinates,
              isAlternative: widget.isAlternative,
              closures: widget.closures,
              mapElementId: _mapElementId,
              onMapTap: widget.onMapTap,
            ),
          ),

          // 2. Top-left Status Pill
          Positioned(
            top: 12,
            left: 12,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: const Color(0xFF111923).withValues(alpha: 0.92),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.border),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.3),
                    blurRadius: 8,
                  ),
                ],
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      color: hasRoute
                          ? (widget.isAlternative
                              ? const Color(0xFFFB923C)
                              : const Color(0xFF38BDF8))
                          : (hasOrigin && hasDest
                              ? AppColors.primary
                              : const Color(0xFFF59E0B)),
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    hasRoute
                        ? (widget.isAlternative
                            ? 'Incident Detour Polyline Rendered'
                            : 'Driving Route Polyline Rendered')
                        : (hasOrigin && hasDest
                            ? 'Origin & Destination Pinned'
                            : hasOrigin
                                ? 'Origin Pinned • Tap for Destination'
                                : hasDest
                                    ? 'Destination Pinned • Tap for Origin'
                                    : 'Tap map to place destination pin'),
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textPrimary,
                    ),
                  ),
                ],
              ),
            ),
          ),

          // 3. Top-right Hazards Pill (if active closures exist)
          if (closuresCount > 0)
            Positioned(
              top: 12,
              right: 12,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: const Color(0xFF161015).withValues(alpha: 0.92),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFEF4444).withValues(alpha: 0.5)),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.3),
                      blurRadius: 8,
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text('⛔ ', style: TextStyle(fontSize: 10)),
                    Text(
                      '$closuresCount active closure${closuresCount > 1 ? "s" : ""} on map',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: Color(0xFFFCA5A5),
                      ),
                    ),
                  ],
                ),
              ),
            ),

          // 4. Instructions hint at bottom
          Positioned(
            bottom: 12,
            left: 12,
            right: 12,
            child: Center(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: const Color(0xFF0C131A).withValues(alpha: 0.82),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: AppColors.border.withValues(alpha: 0.5)),
                ),
                child: Text(
                  hasRoute
                      ? (widget.isAlternative
                          ? '⚠️ Driving route circumvents municipal road closures'
                          : '✓ Driving corridor verified clean against active closures')
                      : '💡 Tap any location on the map to place destination pin',
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: AppColors.textSecondary,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
