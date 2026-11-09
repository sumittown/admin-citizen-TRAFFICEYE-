import 'package:flutter/material.dart';

import '../../../core/constants/app_colors.dart';
import '../../../models/report.dart';
import '../../../routes/app_routes.dart';
import '../../reports/widgets/status_badge.dart';

/// Non-web fallback / testing stub for the urban incident map.
Widget buildPlatformMap({
  required BuildContext context,
  required List<Report> incidents,
  required String mapElementId,
}) {
  return _StubMapWidget(incidents: incidents);
}

class _StubMapWidget extends StatefulWidget {
  final List<Report> incidents;

  const _StubMapWidget({required this.incidents});

  @override
  State<_StubMapWidget> createState() => _StubMapWidgetState();
}

class _StubMapWidgetState extends State<_StubMapWidget> {
  Report? _selectedReport;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: const Color(0xFF0F1722),
      child: Stack(
        children: [
          // Base map indicator
          const Center(
            child: Text(
              'OpenStreetMap Geographic Canvas',
              style: TextStyle(
                fontSize: 12,
                color: AppColors.textMuted,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),

          // Incident marker pins with selection capability
          Positioned(
            top: 50,
            left: 20,
            right: 20,
            child: Wrap(
              spacing: 12,
              runSpacing: 12,
              children: widget.incidents.map((report) {
                final isSelected = _selectedReport?.id == report.id;
                final statusColor = AppColors.getStatusColor(report.status);

                return GestureDetector(
                  onTap: () {
                    setState(() {
                      _selectedReport = report;
                    });
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: isSelected
                          ? AppColors.primary
                          : AppColors.surfaceElevated,
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(
                        color: isSelected ? Colors.white : statusColor,
                        width: isSelected ? 1.5 : 1,
                      ),
                    ),
                    child: Text(
                      '#${report.id}',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        color: isSelected
                            ? AppColors.textInverse
                            : AppColors.textPrimary,
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
          ),

          // Popover card when report marker is tapped
          if (_selectedReport != null)
            Positioned(
              bottom: 14,
              left: 14,
              right: 14,
              child: Material(
                color: AppColors.surfaceElevated,
                borderRadius: BorderRadius.circular(12),
                elevation: 8,
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Row(
                              children: [
                                Text(
                                  '#${_selectedReport!.id} • ${_selectedReport!.categoryName ?? "Incident"}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.textPrimary,
                                  ),
                                ),
                                const Spacer(),
                                StatusBadge(status: _selectedReport!.status),
                              ],
                            ),
                            const SizedBox(height: 3),
                            Text(
                              _selectedReport!.description,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 11,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          minimumSize: const Size(60, 36),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 6,
                          ),
                          textStyle: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        onPressed: () {
                          Navigator.of(context).pushNamed(
                            AppRoutes.reportDetailRoute(_selectedReport!.id),
                            arguments: _selectedReport,
                          );
                        },
                        child: const Text('View'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

void refreshWebMap({
  required String mapElementId,
  required List<Report> incidents,
}) {}

void triggerPlatformLocate({
  required String mapElementId,
  required void Function(String? error) onResult,
}) {
  onResult(null);
}
