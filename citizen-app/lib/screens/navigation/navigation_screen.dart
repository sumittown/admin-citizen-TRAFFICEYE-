import 'package:flutter/material.dart';

import '../../core/constants/app_colors.dart';
import '../../core/utils/geolocation/geolocation_helper.dart';
import '../../models/navigation_route.dart';
import '../../models/road_closure.dart';
import '../../services/navigation_service.dart';
import 'widgets/navigation_map_widget.dart';

/// Dedicated Citizen Navigation Screen (Phase 5).
/// Enables citizens to:
/// - Acquire origin via GPS (with permission-denied / unavailable handling)
/// - Set origin & destination manually or via map tapping & presets
/// - Request real driving directions from GET /api/routes/directions
/// - Inspect route distance, travel duration, routing provider, detour warnings,
///   and verified active road closures
/// - Clearly displays "No Safe Route" when all paths intersect active closures
/// - Follows TrafficEye dark visual design system
class NavigationScreen extends StatefulWidget {
  final NavigationService? navigationService;
  final Future<GeolocationResult> Function({Duration timeout})? locationDetector;

  const NavigationScreen({
    super.key,
    this.navigationService,
    this.locationDetector,
  });

  @override
  State<NavigationScreen> createState() => _NavigationScreenState();
}

class _NavigationScreenState extends State<NavigationScreen> {
  late final NavigationService _navigationService;
  late final Future<GeolocationResult> Function({Duration timeout}) _locationDetector;

  final TextEditingController _originLatController = TextEditingController();
  final TextEditingController _originLngController = TextEditingController();
  final TextEditingController _destLatController = TextEditingController();
  final TextEditingController _destLngController = TextEditingController();

  bool _isDetectingGps = false;
  String? _gpsStatusMessage;
  bool _gpsHasError = false;

  bool _isLoadingRoute = false;
  NavigationRoute? _routeResult;
  String? _routeError;

  List<RoadClosure> _activeClosures = [];

  // Mode for map tap: 'destination' or 'origin'
  String _mapTapMode = 'destination';

  @override
  void initState() {
    super.initState();
    _navigationService = widget.navigationService ?? NavigationService();
    _locationDetector = widget.locationDetector ?? detectCurrentLocation;

    _originLatController.addListener(_onCoordinateChanged);
    _originLngController.addListener(_onCoordinateChanged);
    _destLatController.addListener(_onCoordinateChanged);
    _destLngController.addListener(_onCoordinateChanged);

    _loadActiveClosures();
  }

  Future<void> _loadActiveClosures() async {
    if (!mounted) return;
    try {
      final list = await _navigationService.getActiveClosures();
      if (!mounted) return;
      setState(() {
        _activeClosures = list;
      });
    } catch (_) {}
  }

  void _onCoordinateChanged() {
    if (mounted) {
      setState(() {
        // Step 6: Invalidate previous route when origin or destination changes
        _routeResult = null;
        _routeError = null;
      });
    }
  }

  double? get _parsedOriginLat => double.tryParse(_originLatController.text.trim());
  double? get _parsedOriginLng => double.tryParse(_originLngController.text.trim());
  double? get _parsedDestLat => double.tryParse(_destLatController.text.trim());
  double? get _parsedDestLng => double.tryParse(_destLngController.text.trim());

  /// Step 3: Origin selection via GPS
  Future<void> _detectCurrentLocation() async {
    setState(() {
      _isDetectingGps = true;
      _gpsStatusMessage = null;
      _gpsHasError = false;
    });

    try {
      final result = await _locationDetector(timeout: const Duration(seconds: 10));
      if (!mounted) return;

      if (result.isSuccess && result.latitude != null && result.longitude != null) {
        final lat = result.latitude!;
        final lng = result.longitude!;
        setState(() {
          _originLatController.text = lat.toStringAsFixed(4);
          _originLngController.text = lng.toStringAsFixed(4);
          _isDetectingGps = false;
          _gpsHasError = false;
          final accSuffix = result.accuracy != null ? ' (±${result.accuracy!.round()}m)' : '';
          _gpsStatusMessage = 'GPS acquired: ${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}$accSuffix';
        });
      } else {
        setState(() {
          _isDetectingGps = false;
          _gpsHasError = true;
          _gpsStatusMessage = result.errorMessage ?? 'Unable to detect location coordinates.';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isDetectingGps = false;
          _gpsHasError = true;
          _gpsStatusMessage = 'Location error: $e';
        });
      }
    }
  }

  /// Step 4: Map tap handler
  void _handleMapTap(double lat, double lng) {
    setState(() {
      if (_mapTapMode == 'origin') {
        _originLatController.text = lat.toStringAsFixed(4);
        _originLngController.text = lng.toStringAsFixed(4);
        _mapTapMode = 'destination';
      } else {
        _destLatController.text = lat.toStringAsFixed(4);
        _destLngController.text = lng.toStringAsFixed(4);
      }
    });
  }

  /// Step 5: Routing API Request
  Future<void> _calculateRoute() async {
    final oLat = _parsedOriginLat;
    final oLng = _parsedOriginLng;
    final dLat = _parsedDestLat;
    final dLng = _parsedDestLng;

    if (oLat == null || oLng == null) {
      setState(() {
        _routeError = 'Please specify valid origin coordinates (GPS or manual).';
        _routeResult = null;
      });
      return;
    }

    if (dLat == null || dLng == null) {
      setState(() {
        _routeError = 'Please specify destination coordinates (tap map or enter lat/lng).';
        _routeResult = null;
      });
      return;
    }

    if (oLat == dLat && oLng == dLng) {
      setState(() {
        _routeError = 'Origin and destination must be different coordinates.';
        _routeResult = null;
      });
      return;
    }

    setState(() {
      _isLoadingRoute = true;
      _routeError = null;
      _routeResult = null;
    });

    try {
      final route = await _navigationService.getDirections(
        originLat: oLat,
        originLng: oLng,
        destinationLat: dLat,
        destinationLng: dLng,
      );

      if (!mounted) return;
      setState(() {
        _routeResult = route;
        _isLoadingRoute = false;
        if (!route.success && !route.routeAvailable && route.message != null) {
          _routeError = null; // Let the dedicated result card render the blocked info
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _routeError = 'Failed to calculate driving route: $e';
        _isLoadingRoute = false;
      });
    }
  }

  void _clearDestination() {
    setState(() {
      _destLatController.clear();
      _destLngController.clear();
      _routeResult = null;
      _routeError = null;
    });
  }

  void _clearOrigin() {
    setState(() {
      _originLatController.clear();
      _originLngController.clear();
      _gpsStatusMessage = null;
      _routeResult = null;
      _routeError = null;
    });
  }

  @override
  Widget build(BuildContext context) {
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
                Icons.alt_route_rounded,
                color: AppColors.textInverse,
                size: 20,
              ),
            ),
            const SizedBox(width: 10),
            const Text(
              'Smart Navigation',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: AppColors.textPrimary,
                letterSpacing: -0.2,
              ),
            ),
          ],
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: EdgeInsets.symmetric(
            horizontal: isDesktop ? 32 : 18,
            vertical: 20,
          ),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1040),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Header intro
                  const Text(
                    'Incident-Aware Route Planning',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: AppColors.textPrimary,
                      letterSpacing: -0.3,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Calculate safe driving paths checked against active municipal road closures in real time.',
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Map Display with Route Polyline & Active Closures
                  NavigationMapWidget(
                    originLat: _parsedOriginLat,
                    originLng: _parsedOriginLng,
                    destinationLat: _parsedDestLat,
                    destinationLng: _parsedDestLng,
                    routeCoordinates: _routeResult?.coordinates,
                    isAlternative: _routeResult?.isAlternative ?? false,
                    closures: _activeClosures,
                    onMapTap: _handleMapTap,
                  ),
                  const SizedBox(height: 18),

                  // Two-Column / Stack Form for Origin and Destination
                  if (isDesktop)
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: _buildOriginCard()),
                        const SizedBox(width: 16),
                        Expanded(child: _buildDestinationCard()),
                      ],
                    )
                  else ...[
                    _buildOriginCard(),
                    const SizedBox(height: 16),
                    _buildDestinationCard(),
                  ],

                  const SizedBox(height: 20),

                  // Route Action Button
                  ElevatedButton.icon(
                    key: const Key('btn-calculate-route'),
                    onPressed: _isLoadingRoute ? null : _calculateRoute,
                    icon: _isLoadingRoute
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              valueColor: AlwaysStoppedAnimation<Color>(
                                AppColors.textInverse,
                              ),
                            ),
                          )
                        : const Icon(Icons.directions_car_rounded, size: 20),
                    label: Text(
                      _isLoadingRoute ? 'Checking Safe Routes...' : 'Calculate Safe Driving Route',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.2,
                      ),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      foregroundColor: AppColors.textInverse,
                      minimumSize: const Size.fromHeight(52),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                      elevation: 4,
                      shadowColor: AppColors.primary.withValues(alpha: 0.35),
                    ),
                  ),

                  // Validation / Generic Error Alert
                  if (_routeError != null) ...[
                    const SizedBox(height: 16),
                    Container(
                      key: const Key('nav-error-banner'),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFFEF4444).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: const Color(0xFFEF4444).withValues(alpha: 0.4),
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.warning_amber_rounded, color: Color(0xFFEF4444), size: 20),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              _routeError!,
                              style: const TextStyle(
                                fontSize: 13,
                                color: Color(0xFFFCA5A5),
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  // Route Result Information Section
                  if (_routeResult != null) ...[
                    const SizedBox(height: 22),
                    _buildRouteInformationCard(_routeResult!),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Step 3 UI: Origin Card
  Widget _buildOriginCard() {
    return Card(
      color: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 24,
                  height: 24,
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: const Icon(
                    Icons.my_location_rounded,
                    color: AppColors.primary,
                    size: 14,
                  ),
                ),
                const SizedBox(width: 8),
                const Text(
                  'Starting Point (Origin)',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
                const Spacer(),
                if (_parsedOriginLat != null)
                  IconButton(
                    icon: const Icon(Icons.clear_rounded, size: 16, color: AppColors.textMuted),
                    tooltip: 'Clear Origin',
                    onPressed: _clearOrigin,
                    visualDensity: VisualDensity.compact,
                  ),
              ],
            ),
            const SizedBox(height: 12),

            // GPS Button
            OutlinedButton.icon(
              key: const Key('btn-use-gps'),
              onPressed: _isDetectingGps ? null : _detectCurrentLocation,
              icon: _isDetectingGps
                  ? const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        valueColor: AlwaysStoppedAnimation<Color>(AppColors.primary),
                      ),
                    )
                  : const Icon(Icons.gps_fixed_rounded, size: 16),
              label: Text(
                _isDetectingGps ? 'Detecting GPS...' : 'Use Current Location (GPS)',
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
              ),
              style: OutlinedButton.styleFrom(
                foregroundColor: AppColors.primary,
                side: BorderSide(color: AppColors.primary.withValues(alpha: 0.5)),
                minimumSize: const Size.fromHeight(40),
                backgroundColor: AppColors.primary.withValues(alpha: 0.06),
              ),
            ),

            if (_gpsStatusMessage != null) ...[
              const SizedBox(height: 8),
              Text(
                _gpsStatusMessage!,
                key: const Key('gps-status-text'),
                style: TextStyle(
                  fontSize: 11.5,
                  color: _gpsHasError ? const Color(0xFFFCA5A5) : AppColors.primary,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],

            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('input-origin-lat'),
                    controller: _originLatController,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                    decoration: const InputDecoration(
                      labelText: 'Origin Latitude',
                      hintText: 'e.g. 28.6139',
                      isDense: true,
                    ),
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    key: const Key('input-origin-lng'),
                    controller: _originLngController,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                    decoration: const InputDecoration(
                      labelText: 'Origin Longitude',
                      hintText: 'e.g. 77.2090',
                      isDense: true,
                    ),
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Origin Presets
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                _buildPresetChip('Connaught Pl', 28.6315, 77.2167, isOrigin: true),
                _buildPresetChip('India Gate', 28.6129, 77.2295, isOrigin: true),
                _buildPresetChip('Ring Road', 28.5520, 77.2065, isOrigin: true),
              ],
            ),
          ],
        ),
      ),
    );
  }

  /// Step 4 UI: Destination Card
  Widget _buildDestinationCard() {
    return Card(
      color: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 24,
                  height: 24,
                  decoration: BoxDecoration(
                    color: const Color(0xFFEF4444).withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: const Icon(
                    Icons.flag_rounded,
                    color: Color(0xFFEF4444),
                    size: 14,
                  ),
                ),
                const SizedBox(width: 8),
                const Text(
                  'Destination',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
                const Spacer(),
                if (_parsedDestLat != null)
                  IconButton(
                    key: const Key('btn-clear-destination'),
                    icon: const Icon(Icons.clear_rounded, size: 16, color: AppColors.textMuted),
                    tooltip: 'Clear Destination',
                    onPressed: _clearDestination,
                    visualDensity: VisualDensity.compact,
                  ),
              ],
            ),
            const SizedBox(height: 12),

            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('input-dest-lat'),
                    controller: _destLatController,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                    decoration: const InputDecoration(
                      labelText: 'Dest Latitude',
                      hintText: 'e.g. 28.5672',
                      isDense: true,
                    ),
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    key: const Key('input-dest-lng'),
                    controller: _destLngController,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                    decoration: const InputDecoration(
                      labelText: 'Dest Longitude',
                      hintText: 'e.g. 77.2100',
                      isDense: true,
                    ),
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),

            // Tap on Map hint & Presets
            const Text(
              'Quick Destination Presets:',
              style: TextStyle(fontSize: 11, color: AppColors.textMuted, fontWeight: FontWeight.w500),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                _buildPresetChip('AIIMS Delhi', 28.5672, 77.2100, isOrigin: false),
                _buildPresetChip('Pragati Maidan', 28.6180, 77.2425, isOrigin: false),
                _buildPresetChip('Noida Sec 18', 28.5708, 77.3260, isOrigin: false),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPresetChip(String label, double lat, double lng, {required bool isOrigin}) {
    return ActionChip(
      label: Text(label, style: const TextStyle(fontSize: 11)),
      backgroundColor: AppColors.surfaceElevated,
      side: const BorderSide(color: AppColors.border),
      padding: const EdgeInsets.symmetric(horizontal: 4),
      onPressed: () {
        setState(() {
          if (isOrigin) {
            _originLatController.text = lat.toStringAsFixed(4);
            _originLngController.text = lng.toStringAsFixed(4);
          } else {
            _destLatController.text = lat.toStringAsFixed(4);
            _destLngController.text = lng.toStringAsFixed(4);
          }
        });
      },
    );
  }

  /// Step 6 UI: Route Information Interface
  Widget _buildRouteInformationCard(NavigationRoute route) {
    if (!route.routeAvailable) {
      // No Safe Route Available Card
      return Card(
        key: const Key('card-no-route'),
        color: const Color(0xFF161015),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: const Color(0xFFEF4444).withValues(alpha: 0.6), width: 1.5),
        ),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: const Color(0xFFEF4444).withValues(alpha: 0.2),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.block_rounded, color: Color(0xFFEF4444), size: 24),
                  ),
                  const SizedBox(width: 14),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'No Safe Route Available',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFFFCA5A5),
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'All driving route candidates intersect active road closures or safety buffer corridors.',
                          style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              if (route.message != null) ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0C131A),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Text(
                    route.message!,
                    style: const TextStyle(fontSize: 13, color: AppColors.textPrimary, height: 1.4),
                  ),
                ),
                const SizedBox(height: 12),
              ],

              if (route.warnings.isNotEmpty) ...[
                const Text(
                  'Blocked Corridor Warnings:',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFFFCA5A5),
                  ),
                ),
                const SizedBox(height: 8),
                ...route.warnings.map(
                  (w) => Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('⛔ ', style: TextStyle(fontSize: 12)),
                        Expanded(
                          child: Text(
                            w,
                            style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],

              const SizedBox(height: 10),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.verified_user_outlined, size: 14, color: AppColors.textMuted),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Checked against ${route.checkedClosures} active municipal closures in PostGIS. Zero artificial detours fabricated.',
                      style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    }

    // Safe Route Available Card
    return Card(
      key: const Key('card-safe-route'),
      color: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: route.isAlternative
              ? const Color(0xFFF59E0B).withValues(alpha: 0.6)
              : AppColors.primary.withValues(alpha: 0.6),
          width: 1.5,
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Status Header Badge
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: route.isAlternative
                        ? const Color(0xFFF59E0B).withValues(alpha: 0.15)
                        : AppColors.primary.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: route.isAlternative
                          ? const Color(0xFFF59E0B).withValues(alpha: 0.5)
                          : AppColors.primary.withValues(alpha: 0.5),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        route.isAlternative ? Icons.alt_route_rounded : Icons.check_circle_rounded,
                        size: 15,
                        color: route.isAlternative ? const Color(0xFFF59E0B) : AppColors.primary,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        route.isAlternative
                            ? 'INCIDENT DETOUR ACTIVE'
                            : 'DIRECT ROUTE (CLEAR CORRIDOR)',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: route.isAlternative ? const Color(0xFFF59E0B) : AppColors.primary,
                        ),
                      ),
                    ],
                  ),
                ),
                const Spacer(),
                Text(
                  'Provider: ${route.provider?.toUpperCase() ?? "OSRM"}',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textMuted,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            // Distance & Travel Time Metrics
            Row(
              children: [
                Expanded(
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceElevated,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Estimated Travel Time',
                          style: TextStyle(fontSize: 11, color: AppColors.textMuted),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          route.formattedDuration,
                          key: const Key('metric-duration'),
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: AppColors.primary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceElevated,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Driving Distance',
                          style: TextStyle(fontSize: 11, color: AppColors.textMuted),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          route.formattedDistance,
                          key: const Key('metric-distance'),
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 16),

            // Origin / Destination Coordinate Summary
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFF0C131A),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                children: [
                  Row(
                    children: [
                      const Icon(Icons.my_location_rounded, size: 14, color: AppColors.primary),
                      const SizedBox(width: 8),
                      const Text(
                        'Origin:',
                        style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        '${_originLatController.text}, ${_originLngController.text}',
                        style: const TextStyle(fontSize: 12, color: AppColors.textPrimary, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                  const Divider(height: 12, color: AppColors.border),
                  Row(
                    children: [
                      const Icon(Icons.flag_rounded, size: 14, color: Color(0xFFEF4444)),
                      const SizedBox(width: 8),
                      const Text(
                        'Destination:',
                        style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        '${_destLatController.text}, ${_destLngController.text}',
                        style: const TextStyle(fontSize: 12, color: AppColors.textPrimary, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // Closure Warnings Banner (if route was rerouted around a closure)
            if (route.warnings.isNotEmpty) ...[
              const SizedBox(height: 14),
              Container(
                key: const Key('box-closure-warnings'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF59E0B).withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.4)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.info_outline_rounded, size: 16, color: Color(0xFFF59E0B)),
                        SizedBox(width: 6),
                        Text(
                          'Closure Avoidance & Corridor Advisories:',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFFF59E0B),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    ...route.warnings.map(
                      (w) => Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(
                          '• $w',
                          style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 14),
            Row(
              children: [
                const Icon(Icons.verified_outlined, size: 14, color: AppColors.primary),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    'Verified against ${route.checkedClosures} active road closures in PostGIS.',
                    style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
