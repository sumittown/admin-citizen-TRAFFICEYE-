import 'package:flutter/material.dart';

import '../../core/auth/auth_scope.dart';
import '../../core/constants/app_colors.dart';
import '../../core/utils/date_formatter.dart';
import '../../models/report.dart';
import '../../routes/app_routes.dart';
import '../../services/reports_service.dart';
import '../reports/widgets/status_badge.dart';
import 'widgets/urban_incident_map_widget.dart';

/// Main landing dashboard for authenticated citizens in TrafficEye.
/// Modern Dark UI Redesign:
/// - Dark Navy Backgrounds (#101820 & #111923)
/// - Neon Lime Accent (#B9F34A)
/// - Interactive Urban Map with real incident markers & legend
/// - Large Hero "Report an Issue" neon button
/// - Recent incident feed with status badges, location, and loading/empty/error states
/// - Responsive navigation for Mobile and Desktop
class HomeScreen extends StatefulWidget {
  final ReportsService? reportsService;

  const HomeScreen({super.key, this.reportsService});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late final ReportsService _reportsService;

  List<Report> _incidents = [];
  bool _isLoadingIncidents = true;
  String? _incidentError;
  int _activeNavIndex = 0;

  @override
  void initState() {
    super.initState();
    _reportsService = widget.reportsService ?? ReportsService();
    _loadIncidents();
  }

  Future<void> _loadIncidents() async {
    if (!mounted) return;
    setState(() {
      _isLoadingIncidents = true;
      _incidentError = null;
    });

    try {
      // First attempt to get all city reports for map & feed, with fallback to citizen's own reports
      var list = await _reportsService.getAllReports();
      if (list.isEmpty) {
        list = await _reportsService.getMyReports();
      }

      // Sort newest first
      list.sort((a, b) {
        final aTime = a.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0);
        final bTime = b.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0);
        return bTime.compareTo(aTime);
      });

      if (mounted) {
        setState(() {
          _incidents = list;
          _isLoadingIncidents = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _incidentError = 'Could not load live traffic incidents.';
          _isLoadingIncidents = false;
        });
      }
    }
  }

  Future<void> _confirmLogout(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: AppColors.border),
        ),
        title: const Text('Confirm Logout'),
        content: const Text(
          'Are you sure you want to end your TrafficEye citizen session?',
          style: TextStyle(color: AppColors.textSecondary),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.error,
              foregroundColor: Colors.white,
              minimumSize: const Size(90, 40),
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Logout'),
          ),
        ],
      ),
    );

    if (confirmed == true && context.mounted) {
      final auth = AuthScope.of(context);
      await auth.logout();
      if (context.mounted) {
        Navigator.of(context)
            .pushNamedAndRemoveUntil(AppRoutes.login, (route) => false);
      }
    }
  }

  void _onBottomNavTapped(int index) {
    setState(() => _activeNavIndex = index);
    if (index == 1) {
      Navigator.of(context).pushNamed(AppRoutes.myReports);
    } else if (index == 2) {
      Navigator.of(context).pushNamed(AppRoutes.createReport);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = AuthScope.of(context);
    final user = auth.currentUser;
    final isDesktop = MediaQuery.of(context).size.width >= 860;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        elevation: 0,
        title: Row(
          children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                color: AppColors.primary,
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Icon(
                Icons.traffic_rounded,
                color: AppColors.textInverse,
                size: 20,
              ),
            ),
            const SizedBox(width: 10),
            const Flexible(
              child: Text(
                'TrafficEye Citizen',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: AppColors.textPrimary,
                  letterSpacing: -0.2,
                ),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        actions: [
          if (isDesktop) ...[
            TextButton.icon(
              onPressed: () =>
                  Navigator.of(context).pushNamed(AppRoutes.navigation),
              icon: const Icon(Icons.alt_route_rounded, size: 16),
              label: const Text('Navigation'),
            ),
            const SizedBox(width: 8),
            TextButton.icon(
              onPressed: () =>
                  Navigator.of(context).pushNamed(AppRoutes.myReports),
              icon: const Icon(Icons.receipt_long_rounded, size: 16),
              label: const Text('Submissions'),
            ),
            const SizedBox(width: 8),
            ElevatedButton.icon(
              onPressed: () =>
                  Navigator.of(context).pushNamed(AppRoutes.createReport),
              icon: const Icon(Icons.add_location_alt_rounded, size: 16),
              label: const Text('Report Hazard'),
              style: ElevatedButton.styleFrom(
                minimumSize: const Size(130, 38),
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 8,
                ),
              ),
            ),
            const SizedBox(width: 16),
          ],
          if (!isDesktop)
            IconButton(
              tooltip: 'Smart Navigation',
              icon: const Icon(
                Icons.alt_route_rounded,
                color: AppColors.primary,
              ),
              onPressed: () =>
                  Navigator.of(context).pushNamed(AppRoutes.navigation),
            ),
          IconButton(
            tooltip: 'Refresh Profile (/auth/me)',
            icon: const Icon(
              Icons.refresh_rounded,
              color: AppColors.textSecondary,
            ),
            onPressed: () async {
              await auth.refreshProfile();
              await _loadIncidents();
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(
                    content: Text('Profile synced with backend (/auth/me)'),
                    duration: Duration(seconds: 2),
                  ),
                );
              }
            },
          ),
          IconButton(
            tooltip: 'Logout',
            icon: const Icon(Icons.logout_rounded, color: AppColors.error),
            onPressed: () => _confirmLogout(context),
          ),
          const SizedBox(width: 6),
        ],
      ),
      bottomNavigationBar: isDesktop
          ? null
          : BottomNavigationBar(
              currentIndex: _activeNavIndex,
              onTap: _onBottomNavTapped,
              items: const [
                BottomNavigationBarItem(
                  icon: Icon(Icons.explore_rounded),
                  label: 'Home',
                ),
                BottomNavigationBarItem(
                  icon: Icon(Icons.assignment_rounded),
                  label: 'Submissions',
                ),
                BottomNavigationBarItem(
                  icon: Icon(Icons.add_circle_outline_rounded),
                  label: 'Report',
                ),
              ],
            ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _loadIncidents,
          color: AppColors.primary,
          backgroundColor: AppColors.surface,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: EdgeInsets.symmetric(
              horizontal: isDesktop ? 32 : 18,
              vertical: 22,
            ),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1040),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // 1. Welcome Header & Compact Profile Card
                    _buildWelcomeProfileCard(user),
                    const SizedBox(height: 18),

                    // 2. JWT Session Health Card
                    _buildSessionHealthCard(),
                    const SizedBox(height: 22),

                    // 3. Incident Quick Actions Section (Large Hero Neon Button)
                    _buildHeroActionSection(context),
                    const SizedBox(height: 24),

                    // 4. Urban Map Section with Live Markers & Controls
                    Row(
                      children: [
                        const Icon(
                          Icons.map_rounded,
                          size: 18,
                          color: AppColors.primary,
                        ),
                        const SizedBox(width: 8),
                        const Text(
                          'City Incident Radar',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textPrimary,
                            letterSpacing: -0.2,
                          ),
                        ),
                        const Spacer(),
                        if (_isLoadingIncidents)
                          const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              valueColor: AlwaysStoppedAnimation<Color>(
                                AppColors.primary,
                              ),
                            ),
                          )
                        else
                          Text(
                            '${_incidents.where((r) => r.status != "resolved" && r.status != "rejected").length} active incidents',
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.textSecondary,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    UrbanIncidentMapWidget(
                      incidents: _incidents,
                      isLoading: _isLoadingIncidents,
                      onRefresh: _loadIncidents,
                    ),
                    const SizedBox(height: 28),

                    // 5. Recent Incidents Feed
                    _buildRecentIncidentsSection(context),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildWelcomeProfileCard(dynamic user) {
    final userName = user?.name ?? 'Citizen';
    final userEmail = user?.email ?? '';
    final initial = (userName.isNotEmpty == true)
        ? userName.substring(0, 1).toUpperCase()
        : 'C';

    return Card(
      color: AppColors.surface,
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                // Glowing Avatar
                Container(
                  width: 52,
                  height: 52,
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    shape: BoxShape.circle,
                    border: Border.all(color: AppColors.primary, width: 2),
                    boxShadow: [
                      BoxShadow(
                        color: AppColors.primary.withValues(alpha: 0.25),
                        blurRadius: 10,
                      ),
                    ],
                  ),
                  child: Center(
                    child: Text(
                      initial,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        color: AppColors.primary,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              userName,
                              style: const TextStyle(
                                fontSize: 19,
                                fontWeight: FontWeight.w800,
                                color: AppColors.textPrimary,
                                letterSpacing: -0.3,
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.statusInProgressBg,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: AppColors.statusInProgress.withValues(
                                  alpha: 0.4,
                                ),
                              ),
                            ),
                            child: Text(
                              user?.role?.toUpperCase() ?? 'CITIZEN',
                              style: const TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: AppColors.statusInProgress,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 2),
                      Text(
                        userEmail.isNotEmpty
                            ? userEmail
                            : 'Authenticated TrafficEye Reporter',
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.textSecondary,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const Divider(height: 24),
            Wrap(
              spacing: 24,
              runSpacing: 8,
              children: [
                _buildProfileItem(
                  icon: Icons.tag_rounded,
                  label: 'Citizen ID',
                  value: '#${user?.id ?? '-'}',
                ),
                _buildProfileItem(
                  icon: Icons.phone_outlined,
                  label: 'Phone',
                  value: (user?.phone != null && user!.phone!.isNotEmpty)
                      ? user.phone!
                      : 'Not provided',
                ),
                _buildProfileItem(
                  icon: Icons.calendar_today_outlined,
                  label: 'Member Since',
                  value: user?.createdAt != null
                      ? '${user!.createdAt!.day}/${user.createdAt!.month}/${user.createdAt!.year}'
                      : 'Active Session',
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildProfileItem({
    required IconData icon,
    required String label,
    required String value,
  }) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 16, color: AppColors.textMuted),
        const SizedBox(width: 8),
        Text(
          '$label: ',
          style: const TextStyle(
            fontSize: 12,
            color: AppColors.textSecondary,
            fontWeight: FontWeight.w500,
          ),
        ),
        Text(
          value,
          style: const TextStyle(
            fontSize: 12,
            color: AppColors.textPrimary,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }

  Widget _buildSessionHealthCard() {
    return Card(
      color: AppColors.surfaceMuted,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: AppColors.statusResolved.withValues(alpha: 0.35),
        ),
      ),
      child: const Padding(
        padding: EdgeInsets.symmetric(horizontal: 18, vertical: 14),
        child: Row(
          children: [
            Icon(
              Icons.verified_user_rounded,
              color: AppColors.statusResolved,
              size: 24,
            ),
            SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'JWT Session Verified',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: AppColors.statusResolved,
                    ),
                  ),
                  SizedBox(height: 2),
                  Text(
                    'Bearer authentication token active and stored in local preferences.',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeroActionSection(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'Incident Actions',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w800,
            color: AppColors.textPrimary,
          ),
        ),
        const SizedBox(height: 12),

        // Large Hero Neon-Lime "Report an Issue" button
        ElevatedButton.icon(
          onPressed: () {
            Navigator.of(context).pushNamed(AppRoutes.createReport);
          },
          icon: const Icon(
            Icons.add_location_alt_rounded,
            size: 22,
            color: AppColors.textInverse,
          ),
          label: const Text(
            'Report an Issue',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.2,
            ),
          ),
          style: ElevatedButton.styleFrom(
            backgroundColor: AppColors.primary,
            foregroundColor: AppColors.textInverse,
            minimumSize: const Size.fromHeight(54),
            padding: const EdgeInsets.symmetric(vertical: 16),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
            shadowColor: AppColors.primary.withValues(alpha: 0.4),
            elevation: 4,
          ),
        ),
        const SizedBox(height: 12),

        // Dual quick action buttons: "Report Issue" & "My Reports" (Preserving widget_test expectations)
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () {
                  Navigator.of(context).pushNamed(AppRoutes.createReport);
                },
                icon: const Icon(Icons.camera_alt_outlined, size: 18),
                label: const Text('Report Issue'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(44),
                  foregroundColor: AppColors.textPrimary,
                  backgroundColor: AppColors.surface,
                  side: const BorderSide(color: AppColors.border),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () {
                  Navigator.of(context).pushNamed(AppRoutes.myReports);
                },
                icon: const Icon(Icons.list_alt_rounded, size: 18),
                label: const Text('My Reports'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(44),
                  foregroundColor: AppColors.textPrimary,
                  backgroundColor: AppColors.surface,
                  side: const BorderSide(color: AppColors.border),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),

        // Navigation Quick Action Button
        OutlinedButton.icon(
          key: const Key('btn-home-navigation'),
          onPressed: () {
            Navigator.of(context).pushNamed(AppRoutes.navigation);
          },
          icon: const Icon(
            Icons.alt_route_rounded,
            size: 18,
            color: AppColors.primary,
          ),
          label: const Text('Smart Navigation & Alternate Routes'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(44),
            foregroundColor: AppColors.primary,
            backgroundColor: AppColors.surface,
            side: BorderSide(color: AppColors.primary.withValues(alpha: 0.5)),
          ),
        ),
      ],
    );
  }

  Widget _buildRecentIncidentsSection(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Icon(
              Icons.history_rounded,
              size: 18,
              color: AppColors.primary,
            ),
            const SizedBox(width: 8),
            const Text(
              'Recent Incidents',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: AppColors.textPrimary,
                letterSpacing: -0.2,
              ),
            ),
            const Spacer(),
            TextButton(
              onPressed: () {
                Navigator.of(context).pushNamed(AppRoutes.myReports);
              },
              child: const Text(
                'View All',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),

        if (_isLoadingIncidents) ...[
          _buildIncidentSkeleton(),
          const SizedBox(height: 10),
          _buildIncidentSkeleton(),
        ] else if (_incidentError != null) ...[
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.error.withValues(alpha: 0.3)),
            ),
            child: Row(
              children: [
                const Icon(Icons.error_outline_rounded, color: AppColors.error),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    _incidentError!,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ),
                TextButton(
                  onPressed: _loadIncidents,
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ] else if (_incidents.isEmpty) ...[
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.border),
            ),
            child: Column(
              children: [
                Container(
                  width: 52,
                  height: 52,
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: const Icon(
                    Icons.check_circle_outline_rounded,
                    color: AppColors.success,
                    size: 28,
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'No active incidents in your area',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'City roads are currently clear. Spot a hazard? Submit a report now.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12,
                    color: AppColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 16),
                ElevatedButton.icon(
                  onPressed: () {
                    Navigator.of(context).pushNamed(AppRoutes.createReport);
                  },
                  icon: const Icon(Icons.add_location_alt_rounded, size: 16),
                  label: const Text('Report an Issue'),
                  style: ElevatedButton.styleFrom(
                    minimumSize: const Size(160, 40),
                  ),
                ),
              ],
            ),
          ),
        ] else ...[
          ..._incidents
              .take(5)
              .map((report) => _buildRecentIncidentCard(report)),
        ],
      ],
    );
  }

  Widget _buildRecentIncidentCard(Report report) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      color: AppColors.surface,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () {
          Navigator.of(context).pushNamed(
            AppRoutes.reportDetailRoute(report.id),
            arguments: report,
          );
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceMuted,
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Text(
                      '#${report.id}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      report.categoryName ?? 'Hazard Report',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary,
                        letterSpacing: -0.2,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  StatusBadge(status: report.status),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                report.description.isNotEmpty
                    ? report.description
                    : 'No description provided',
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 13,
                  color: AppColors.textSecondary,
                  height: 1.35,
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  const Icon(
                    Icons.access_time_rounded,
                    size: 13,
                    color: AppColors.textMuted,
                  ),
                  const SizedBox(width: 5),
                  Text(
                    DateFormatter.formatDateTime(report.createdAt),
                    style: const TextStyle(
                      fontSize: 11,
                      color: AppColors.textMuted,
                    ),
                  ),
                  const SizedBox(width: 14),
                  const Icon(
                    Icons.location_on_outlined,
                    size: 13,
                    color: AppColors.primary,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    '${report.latitude.toStringAsFixed(4)}, ${report.longitude.toStringAsFixed(4)}',
                    style: const TextStyle(
                      fontSize: 11,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const Spacer(),
                  const Text(
                    'View details',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AppColors.primary,
                    ),
                  ),
                  const SizedBox(width: 3),
                  const Icon(
                    Icons.arrow_forward_ios_rounded,
                    size: 10,
                    color: AppColors.primary,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildIncidentSkeleton() {
    return Container(
      height: 86,
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 14,
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
              const SizedBox(width: 10),
              Container(
                width: 140,
                height: 14,
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Container(
            width: double.infinity,
            height: 12,
            decoration: BoxDecoration(
              color: AppColors.surfaceMuted,
              borderRadius: BorderRadius.circular(4),
            ),
          ),
        ],
      ),
    );
  }
}
