import 'package:flutter/material.dart';

import '../../../core/constants/app_colors.dart';
import '../../../models/report.dart';
import 'urban_map_platform.dart';

/// Real Interactive Geographic Map widget displaying civic & traffic incidents.
/// Uses real OpenStreetMap & Dark Mode street tiles, actual latitude/longitude
/// incident markers, full popup details, working zoom/locate/layer controls,
/// and active status count calculations.
class UrbanIncidentMapWidget extends StatefulWidget {
  final List<Report> incidents;
  final bool isLoading;
  final VoidCallback? onRefresh;

  const UrbanIncidentMapWidget({
    super.key,
    required this.incidents,
    this.isLoading = false,
    this.onRefresh,
  });

  @override
  State<UrbanIncidentMapWidget> createState() => _UrbanIncidentMapWidgetState();
}

class _UrbanIncidentMapWidgetState extends State<UrbanIncidentMapWidget> {
  bool _showLegend = false;
  final String _mapElementId = 'trafficeye-citizen-leaflet-map';

  /// Calculate active incidents count based on documented active-status rules:
  /// (pending, under_review, in_progress). Terminal states (resolved, rejected) are excluded.
  int get _activeCount => widget.incidents
      .where((r) => r.status != 'resolved' && r.status != 'rejected')
      .length;

  @override
  void didUpdateWidget(UrbanIncidentMapWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.incidents != widget.incidents) {
      refreshWebMap(
        mapElementId: _mapElementId,
        incidents: widget.incidents,
      );
    }
  }

  void _locateUser() {
    triggerPlatformLocate(
      mapElementId: _mapElementId,
      onResult: (error) {
        if (error != null && mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('⚠️ $error'),
              backgroundColor: AppColors.surfaceElevated,
              behavior: SnackBarBehavior.floating,
              duration: const Duration(seconds: 4),
            ),
          );
        }
      },
    );
  }

  @override
  Widget build(BuildContext context) {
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
          // 1. Real Leaflet Geographic Map View (with OpenStreetMap / Dark Mode tiles)
          Positioned.fill(
            child: buildPlatformMap(
              context: context,
              incidents: widget.incidents,
              mapElementId: _mapElementId,
            ),
          ),

          // 2. Top HUD: Spatial Active Status Count Indicator
          Positioned(
            top: 14,
            left: 14,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: AppColors.surface.withValues(alpha: 0.92),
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
                      color: AppColors.primary,
                      shape: BoxShape.circle,
                      boxShadow: [
                        BoxShadow(
                          color: AppColors.primary.withValues(alpha: 0.6),
                          blurRadius: 6,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    'Live Spatial Map • $_activeCount active',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                      letterSpacing: 0.2,
                    ),
                  ),
                ],
              ),
            ),
          ),

          // 3. Quick Map Floating Controls (Locate Me, Toggle Legend)
          Positioned(
            bottom: 14,
            right: 14,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _buildMapControlBtn(
                  icon: Icons.my_location_rounded,
                  tooltip: 'Locate My Position',
                  onTap: _locateUser,
                ),
                const SizedBox(height: 8),
                _buildMapControlBtn(
                  icon: _showLegend
                      ? Icons.layers_clear_rounded
                      : Icons.layers_rounded,
                  tooltip: 'Toggle Legend',
                  color: _showLegend ? AppColors.primary : null,
                  onTap: () {
                    setState(() => _showLegend = !_showLegend);
                  },
                ),
              ],
            ),
          ),

          // 4. Legend Overlay Panel (Collapsible)
          if (_showLegend)
            Positioned(
              bottom: 14,
              left: 14,
              child: Container(
                padding: const EdgeInsets.all(12),
                constraints: const BoxConstraints(maxWidth: 240),
                decoration: BoxDecoration(
                  color: AppColors.surface.withValues(alpha: 0.95),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.4),
                      blurRadius: 10,
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Map Legend',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        InkWell(
                          onTap: () => setState(() => _showLegend = false),
                          child: const Icon(
                            Icons.close,
                            size: 14,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                    const Divider(height: 12),
                    _buildLegendRow(
                      AppColors.statusPending,
                      'Pending Verification',
                    ),
                    const SizedBox(height: 4),
                    _buildLegendRow(
                      AppColors.statusUnderReview,
                      'Under Review',
                    ),
                    const SizedBox(height: 4),
                    _buildLegendRow(
                      AppColors.statusInProgress,
                      'In Progress / Crew Dispatched',
                    ),
                    const SizedBox(height: 4),
                    _buildLegendRow(
                      AppColors.statusResolved,
                      'Resolved Hazard',
                    ),
                    const SizedBox(height: 4),
                    _buildLegendRow(
                      AppColors.statusRejected,
                      'Rejected / Duplicate',
                    ),
                  ],
                ),
              ),
            ),

          // 5. Loading overlay
          if (widget.isLoading)
            Positioned.fill(
              child: Container(
                color: Colors.black26,
                child: const Center(
                  child: SizedBox(
                    width: 28,
                    height: 28,
                    child: CircularProgressIndicator(
                      strokeWidth: 2.5,
                      valueColor: AlwaysStoppedAnimation<Color>(
                        AppColors.primary,
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildMapControlBtn({
    required IconData icon,
    required String tooltip,
    required VoidCallback onTap,
    Color? color,
  }) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: AppColors.surface.withValues(alpha: 0.9),
        borderRadius: BorderRadius.circular(8),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(8),
          child: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: AppColors.border),
            ),
            child: Icon(icon, size: 18, color: color ?? AppColors.textPrimary),
          ),
        ),
      ),
    );
  }

  Widget _buildLegendRow(Color color, String text) {
    return Row(
      children: [
        Container(
          width: 9,
          height: 9,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 10,
              color: AppColors.textSecondary,
            ),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}
