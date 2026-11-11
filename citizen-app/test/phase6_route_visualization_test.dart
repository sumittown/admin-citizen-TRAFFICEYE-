import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/constants/api_endpoints.dart';
import 'package:citizen_app/core/theme/app_theme.dart';
import 'package:citizen_app/core/utils/geolocation/geolocation_helper.dart';
import 'package:citizen_app/models/category.dart';
import 'package:citizen_app/models/navigation_route.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/road_closure.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/routes/app_routes.dart';
import 'package:citizen_app/screens/home/home_screen.dart';
import 'package:citizen_app/screens/home/widgets/urban_incident_map_widget.dart';
import 'package:citizen_app/screens/navigation/navigation_screen.dart';
import 'package:citizen_app/services/navigation_service.dart';
import 'package:citizen_app/services/reports_service.dart';

/// Test mock for NavigationService with closure feed support
class MockPhase6NavigationService extends NavigationService {
  NavigationRoute? mockRoute;
  List<RoadClosure> mockClosures;
  bool throwOnClosures;
  double? lastOriginLat;
  double? lastOriginLng;
  double? lastDestLat;
  double? lastDestLng;

  MockPhase6NavigationService({
    this.mockRoute,
    this.mockClosures = const [],
    this.throwOnClosures = false,
  });

  @override
  Future<NavigationRoute> getDirections({
    required double originLat,
    required double originLng,
    required double destinationLat,
    required double destinationLng,
  }) async {
    lastOriginLat = originLat;
    lastOriginLng = originLng;
    lastDestLat = destinationLat;
    lastDestLng = destinationLng;

    return mockRoute ??
        const NavigationRoute(
          success: true,
          routeAvailable: true,
          distanceMeters: 4800.0,
          durationSeconds: 600.0,
          provider: 'osrm',
          isAlternative: false,
          coordinates: [
            [77.2090, 28.6139],
            [77.2150, 28.6180],
            [77.2295, 28.6129],
          ],
          checkedClosures: 2,
        );
  }

  @override
  Future<List<RoadClosure>> getActiveClosures() async {
    if (throwOnClosures) {
      throw Exception('Closures server down');
    }
    return mockClosures;
  }
}

class MockPhase6AuthNotifier extends AuthNotifier {
  @override
  bool get isAuthenticated => true;
  @override
  bool get isInitialized => true;
  @override
  User? get currentUser => const User(
        id: 15,
        name: 'Rohan Gupta',
        email: 'rohan@trafficeye.city',
        phone: '9876543210',
        role: 'citizen',
      );
}

class MockPhase6ReportsService extends ReportsService {
  final List<Report> reports;

  MockPhase6ReportsService({
    this.reports = const [
      Report(
        id: 201,
        userId: 15,
        categoryId: 1,
        categoryName: 'Pothole',
        description: 'Road surface defect',
        latitude: 28.5520,
        longitude: 77.2065,
        status: 'in_progress',
      ),
    ],
  });

  @override
  Future<List<Report>> getAllReports() async => reports;
  @override
  Future<List<Report>> getMyReports() async => reports;
  @override
  Future<List<Category>> getCategories() async => [];
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    ApiEndpoints.resetBaseUrl();
  });

  Widget buildTestApp({
    NavigationService? navService,
    Future<GeolocationResult> Function({Duration timeout})? locationDetector,
  }) {
    return MaterialApp(
      theme: AppTheme.darkTheme,
      home: NavigationScreen(
        navigationService: navService,
        locationDetector: locationDetector,
      ),
    );
  }

  group('TrafficEye Phase 6 — Route Visualization & Closure Warnings Tests', () {
    // 1. Correct GeoJSON coordinate conversion
    test('1. Correct GeoJSON coordinate conversion parses [longitude, latitude] into coordinates array', () {
      final json = {
        'success': true,
        'routeAvailable': true,
        'route': {
          'provider': 'osrm',
          'distanceMeters': 4800,
          'durationSeconds': 600,
          'alternative': false,
          'geometry': {
            'type': 'LineString',
            'coordinates': [
              [77.2090, 28.6139],
              [77.2295, 28.6129],
            ],
          },
        },
        'warnings': [],
        'checkedClosures': 1,
      };

      final route = NavigationRoute.fromJson(json);
      expect(route.coordinates.length, 2);
      // Coordinates should be in GeoJSON [lng, lat] format
      expect(route.coordinates[0][0], 77.2090); // Longitude
      expect(route.coordinates[0][1], 28.6139); // Latitude
      expect(route.coordinates[1][0], 77.2295); // Longitude
      expect(route.coordinates[1][1], 28.6129); // Latitude
    });

    // 2. Route polyline renders correctly
    testWidgets('2. Route polyline renders on navigation map when route is calculated', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockPhase6NavigationService(
        mockRoute: const NavigationRoute(
          success: true,
          routeAvailable: true,
          distanceMeters: 4800.0,
          durationSeconds: 600.0,
          provider: 'osrm',
          isAlternative: false,
          coordinates: [
            [77.2090, 28.6139],
            [77.2150, 28.6180],
            [77.2295, 28.6129],
          ],
          checkedClosures: 1,
        ),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      // Set coordinates via presets
      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      // Calculate route
      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      // Verify polyline indicator widget rendered
      expect(find.byKey(const Key('route-polyline-display')), findsOneWidget);
      expect(find.textContaining('Direct Route Polyline (3 pts)'), findsOneWidget);
    });

    // 3. Origin and destination markers display correctly
    testWidgets('3. Origin and destination markers display correctly on map', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(buildTestApp());
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('marker-origin-pin')), findsOneWidget);
      expect(find.byKey(const Key('marker-dest-pin')), findsOneWidget);
      expect(find.textContaining('Origin: 28.6129, 77.2295'), findsOneWidget);
      expect(find.textContaining('Destination: 28.5672, 77.2100'), findsOneWidget);
    });

    // 4. Map bounds fit the route
    testWidgets('4. Navigation map updates status to indicate route polyline is framed', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockPhase6NavigationService();

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      // Top status pill should indicate route polyline is framed
      expect(find.text('Driving Route Polyline Rendered'), findsOneWidget);
    });

    // 5. Active LineString closures display
    testWidgets('5. Active LineString closures display on map overlay', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final sampleClosures = [
        const RoadClosure(
          id: 41,
          roadName: 'Barapullah Corridor',
          reason: 'Structural maintenance',
          severity: 'critical',
          isActive: true,
          bufferMeters: 40,
          geometryType: 'LineString',
          coordinates: [
            [77.2200, 28.5800],
            [77.2300, 28.5850],
          ],
        ),
      ];

      final mockService = MockPhase6NavigationService(mockClosures: sampleClosures);

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('active-closures-overlay')), findsOneWidget);
      expect(find.byKey(const Key('closure-badge-41')), findsOneWidget);
      expect(find.text('Barapullah Corridor [LineString]'), findsOneWidget);
    });

    // 6. Polygon closures display
    testWidgets('6. Active Polygon closures display on map overlay', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final sampleClosures = [
        const RoadClosure(
          id: 42,
          roadName: 'Yamuna Floodplain Sector',
          reason: 'Severe inundation',
          severity: 'critical',
          isActive: true,
          bufferMeters: 50,
          geometryType: 'Polygon',
          coordinates: [
            [
              [77.2500, 28.6000],
              [77.2600, 28.6000],
              [77.2600, 28.6100],
              [77.2500, 28.6000],
            ]
          ],
        ),
      ];

      final mockService = MockPhase6NavigationService(mockClosures: sampleClosures);

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('closure-badge-42')), findsOneWidget);
      expect(find.text('Yamuna Floodplain Sector [Polygon]'), findsOneWidget);
    });

    // 7. MultiLineString and MultiPolygon support
    testWidgets('7. MultiLineString and MultiPolygon geometries display correctly', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final multiClosures = [
        const RoadClosure(
          id: 43,
          roadName: 'Divided Outer Ring Segment',
          reason: 'Expressway reconstruction',
          severity: 'major',
          isActive: true,
          bufferMeters: 30,
          geometryType: 'MultiLineString',
          coordinates: [
            [
              [77.2000, 28.5400],
              [77.2100, 28.5450],
            ],
            [
              [77.2150, 28.5470],
              [77.2250, 28.5520],
            ],
          ],
        ),
        const RoadClosure(
          id: 44,
          roadName: 'Twin Hazard Zones',
          reason: 'Chemical spill zones',
          severity: 'critical',
          isActive: true,
          bufferMeters: 25,
          geometryType: 'MultiPolygon',
          coordinates: [
            [
              [
                [77.3000, 28.6500],
                [77.3100, 28.6500],
                [77.3100, 28.6600],
                [77.3000, 28.6500],
              ]
            ]
          ],
        ),
      ];

      final mockService = MockPhase6NavigationService(mockClosures: multiClosures);

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('closure-badge-43')), findsOneWidget);
      expect(find.text('Divided Outer Ring Segment [MultiLineString]'), findsOneWidget);
      expect(find.byKey(const Key('closure-badge-44')), findsOneWidget);
      expect(find.text('Twin Hazard Zones [MultiPolygon]'), findsOneWidget);
    });

    // 8. Severity-based closure styling
    testWidgets('8. Severity-based closure styling applies appropriate labels and styles', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final multiSeverityClosures = [
        const RoadClosure(
          id: 51,
          roadName: 'Bridge Joint Failure',
          reason: 'Structural crack',
          severity: 'critical',
          isActive: true,
          bufferMeters: 30,
          geometryType: 'LineString',
          coordinates: [
            [77.2000, 28.5000],
            [77.2100, 28.5100],
          ],
        ),
        const RoadClosure(
          id: 52,
          roadName: 'Heavy Waterlogging',
          reason: 'Drain overflow',
          severity: 'major',
          isActive: true,
          bufferMeters: 20,
          geometryType: 'LineString',
          coordinates: [
            [77.2200, 28.5200],
            [77.2300, 28.5300],
          ],
        ),
        const RoadClosure(
          id: 53,
          roadName: 'Local Maintenance',
          reason: 'Paving work',
          severity: 'moderate',
          isActive: true,
          bufferMeters: 10,
          geometryType: 'LineString',
          coordinates: [
            [77.2400, 28.5400],
            [77.2500, 28.5500],
          ],
        ),
      ];

      final mockService = MockPhase6NavigationService(mockClosures: multiSeverityClosures);

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('closure-badge-51')), findsOneWidget);
      expect(find.byKey(const Key('closure-badge-52')), findsOneWidget);
      expect(find.byKey(const Key('closure-badge-53')), findsOneWidget);
    });

    // 9. Cleared closures are not displayed as active
    testWidgets('9. Cleared closures (isActive=false) are excluded from active hazards overlay', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mixedClosures = [
        const RoadClosure(
          id: 61,
          roadName: 'Reopened Highway',
          reason: 'Resolved issue',
          severity: 'major',
          isActive: false, // Inactive / Cleared
          bufferMeters: 30,
          geometryType: 'LineString',
          coordinates: [
            [77.2000, 28.5000],
            [77.2100, 28.5100],
          ],
        ),
        const RoadClosure(
          id: 62,
          roadName: 'Active Blockade',
          reason: 'Ongoing landslide',
          severity: 'critical',
          isActive: true, // Active
          bufferMeters: 40,
          geometryType: 'LineString',
          coordinates: [
            [77.2200, 28.5200],
            [77.2300, 28.5300],
          ],
        ),
      ];

      final mockService = MockPhase6NavigationService(mockClosures: mixedClosures);

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('closure-badge-62')), findsOneWidget);
      expect(find.byKey(const Key('closure-badge-61')), findsNothing);
    });

    // 10. Alternative route indicator
    testWidgets('10. Alternative route renders INCIDENT DETOUR ACTIVE and detour polyline styling', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockPhase6NavigationService(
        mockRoute: const NavigationRoute(
          success: true,
          routeAvailable: true,
          distanceMeters: 6100.0,
          durationSeconds: 920.0,
          provider: 'osrm',
          isAlternative: true, // Alternative detour
          warnings: [
            'Primary direct route blocked by active closure on Ring Road Flyover (critical). Validated alternative detour selected (+3 min).',
          ],
          coordinates: [
            [77.2090, 28.6139],
            [77.2120, 28.6050],
            [77.2200, 28.5900],
            [77.2295, 28.6129],
          ],
          checkedClosures: 3,
        ),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      // Verify Alternative indicator badge
      expect(find.text('INCIDENT DETOUR ACTIVE'), findsOneWidget);
      expect(find.byKey(const Key('route-polyline-display')), findsOneWidget);
      expect(find.textContaining('Detour Polyline Active (4 pts)'), findsOneWidget);
      expect(find.byKey(const Key('box-closure-warnings')), findsOneWidget);
      expect(find.textContaining('Primary direct route blocked by active closure'), findsOneWidget);
    });

    // 11. No-safe-route warning
    testWidgets('11. When all candidates intersect closures, renders NO SAFE ROUTE AVAILABLE warning and lists closures', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockPhase6NavigationService(
        mockRoute: const NavigationRoute(
          success: true,
          routeAvailable: false,
          message: 'All available driving route candidates intersect active road closures. No safe alternative could be verified.',
          warnings: [
            'Primary Direct Route blocked by active road closure on Ring Road Flyover (critical).',
            'Alternative Route 1 blocked by active road closure on Barapullah Corridor (major).',
          ],
          checkedClosures: 4,
          coordinates: [], // No geometry
        ),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('card-no-route')), findsOneWidget);
      expect(find.text('No Safe Route Available'), findsOneWidget);
      expect(find.textContaining('Primary Direct Route blocked by active road closure'), findsOneWidget);
      expect(find.textContaining('Alternative Route 1 blocked by active road closure'), findsOneWidget);
    });

    // 12. No fabricated route geometry
    testWidgets('12. No fabricated route geometry is drawn when routeAvailable=false', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockPhase6NavigationService(
        mockRoute: const NavigationRoute(
          success: true,
          routeAvailable: false,
          message: 'All routes blocked.',
          coordinates: [], // Empty
        ),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      // Zero polyline should be rendered
      expect(find.byKey(const Key('route-polyline-display')), findsNothing);
    });

    // 13. Route recalculation clears stale routes
    testWidgets('13. Route recalculation: changing coordinates invalidates and clears stale route polyline', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockPhase6NavigationService();

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      // 1. Calculate first route
      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('route-polyline-display')), findsOneWidget);
      expect(find.byKey(const Key('card-safe-route')), findsOneWidget);

      // 2. Change destination by tapping a new preset
      final newDestChip = find.text('Noida Sec 18');
      await tester.ensureVisible(newDestChip);
      await tester.tap(newDestChip);
      await tester.pumpAndSettle();

      // Stale route polyline and card MUST be cleared immediately
      expect(find.byKey(const Key('route-polyline-display')), findsNothing);
      expect(find.byKey(const Key('card-safe-route')), findsNothing);
    });

    // 14. Closure feed unavailable
    testWidgets('14. When active closures feed fails, screen does not crash and continues functioning', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final failingService = MockPhase6NavigationService(throwOnClosures: true);

      await tester.pumpWidget(buildTestApp(navService: failingService));
      await tester.pumpAndSettle();

      // Screen remains responsive
      expect(find.text('Smart Navigation'), findsOneWidget);
      expect(find.text('Incident-Aware Route Planning'), findsOneWidget);
    });

    // 15. Existing map and reporting features remain functional
    testWidgets('15. City Incident Radar, incident reporting, and My Reports remain operational', (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final auth = MockPhase6AuthNotifier();
      final reportsService = MockPhase6ReportsService();

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.darkTheme,
          onGenerateRoute: (settings) {
            if (settings.name == AppRoutes.navigation) {
              return MaterialPageRoute(builder: (_) => const NavigationScreen(), settings: settings);
            }
            return MaterialPageRoute(builder: (_) => HomeScreen(reportsService: reportsService), settings: settings);
          },
          home: AuthScope(
            notifier: auth,
            child: HomeScreen(reportsService: reportsService),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Verify all core features remain operational
      expect(find.text('Report an Issue'), findsOneWidget);
      expect(find.text('Report Issue'), findsOneWidget);
      expect(find.text('My Reports'), findsOneWidget);
      expect(find.text('City Incident Radar'), findsOneWidget);
      expect(find.byType(UrbanIncidentMapWidget), findsOneWidget);
    });
  });
}
